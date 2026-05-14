from datetime import datetime, timezone

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .alarm_service import AlarmOrchestrator
from .config import config
from .device_monitor import DeviceMonitor
from .event_hub import EventHub
from .models import ZoneEvent
from .modbus_client import ClpModbusGateway
from .state_store import load_state, save_state

app = FastAPI(title="FFT Secure Point Alarm Manager", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

event_hub = EventHub()
modbus = ClpModbusGateway(config)
device_monitor = DeviceMonitor()
orchestrator = AlarmOrchestrator(
    modbus=modbus, event_hub=event_hub, device_monitor=device_monitor
)
clp_configs: dict[str, dict] = {
    "clp-01": {"name": "CLP 01", "ip": "192.168.0.6", "mask": "255.255.255.0", "gateway": "192.168.0.254", "modbus_port": 502, "zones": "1,2"},
    "clp-02": {"name": "CLP 02", "ip": "192.168.0.7", "mask": "255.255.255.0", "gateway": "192.168.0.254", "modbus_port": 502, "zones": "3,4"},
    "clp-03": {"name": "CLP 03", "ip": "192.168.0.8", "mask": "255.255.255.0", "gateway": "192.168.0.254", "modbus_port": 502, "zones": "5,6"},
    "clp-04": {"name": "CLP 04", "ip": "192.168.0.9", "mask": "255.255.255.0", "gateway": "192.168.0.254", "modbus_port": 502, "zones": "7,8"},
}


def _sync_from_persisted_state() -> None:
    state = load_state()
    devices_state = state.get("devices")
    if isinstance(devices_state, list):
        device_monitor.apply_saved_network(devices_state)

    modbus_state = state.get("modbus_siren")
    if isinstance(modbus_state, dict):
        unit_id = modbus_state.get("unit_id")
        coil_address = modbus_state.get("coil_address")
        inverted_logic = modbus_state.get("inverted_logic")
        if isinstance(unit_id, int):
            config.siren.unit_id = unit_id
        if isinstance(coil_address, int):
            config.siren.coil_address = coil_address
        if isinstance(inverted_logic, bool):
            config.siren.inverted_logic = inverted_logic

    network_state = state.get("network")
    if isinstance(network_state, dict):
        secure_point_ip = network_state.get("secure_point_ip")
        server_ip = network_state.get("server_ip")
        clp_ip = network_state.get("clp_ip")
        modbus_port = network_state.get("modbus_port")
        if isinstance(secure_point_ip, str):
            config.network.secure_point_ip = secure_point_ip
        if isinstance(server_ip, str):
            config.network.server_ip = server_ip
        if isinstance(clp_ip, str):
            config.network.clp_ip = clp_ip
        if isinstance(modbus_port, int):
            config.network.modbus_port = modbus_port

    saved_clp_configs = state.get("clp_configs")
    if isinstance(saved_clp_configs, dict):
        for clp_id, row in saved_clp_configs.items():
            if clp_id in clp_configs and isinstance(row, dict):
                clp_configs[clp_id].update(row)
                device_monitor.update_network(
                    device_id=clp_id,
                    ip=str(clp_configs[clp_id].get("ip", "")),
                    port=int(clp_configs[clp_id].get("modbus_port", 502)),
                )


def _persist_runtime_state() -> None:
    save_state(
        {
            "devices": device_monitor.snapshot(),
            "modbus_siren": {
                "unit_id": config.siren.unit_id,
                "coil_address": config.siren.coil_address,
                "inverted_logic": config.siren.inverted_logic,
            },
            "network": {
                "secure_point_ip": config.network.secure_point_ip,
                "server_ip": config.network.server_ip,
                "clp_ip": config.network.clp_ip,
                "modbus_port": config.network.modbus_port,
            },
            "clp_configs": clp_configs,
        }
    )


_sync_from_persisted_state()


class ZoneAlertRequest(BaseModel):
    zone_id: int = Field(ge=1, le=9999)


class DeviceNetworkUpdateRequest(BaseModel):
    ip: str
    port: int | None = Field(default=None, ge=1, le=65535)

class ModbusSirenConfigUpdateRequest(BaseModel):
    unit_id: int = Field(ge=1, le=247)
    coil_address: int = Field(ge=0, le=65535)
    inverted_logic: bool = False


class ClpConfigUpdateRequest(BaseModel):
    ip: str
    mask: str
    gateway: str
    modbus_port: int = Field(ge=1, le=65535)
    zones: str


@app.get("/health")
def health() -> dict:
    return {
        "status": "ok",
        "secure_point_ip": config.network.secure_point_ip,
        "server_ip": config.network.server_ip,
        "clp_ip": config.network.clp_ip,
        "modbus_port": config.network.modbus_port,
    }


@app.get("/state")
def state() -> dict:
    return {
        "siren_active": orchestrator.state.siren_active,
        "last_zone_id": orchestrator.state.last_zone_id,
        "last_event_at": orchestrator.state.last_event_at,
        "zone_sirens": orchestrator.zone_sirens,
        "clp_feedback_siren_state": orchestrator.clp_feedback_siren_state,
    }


@app.get("/devices")
def devices() -> dict:
    device_monitor.refresh_operational_status()
    return {"items": device_monitor.snapshot()}

@app.get("/packet-logs")
def packet_logs() -> dict:
    return {"items": orchestrator.packet_logs}


@app.get("/clp-configs")
def get_clp_configs() -> dict:
    return {"items": [{"id": clp_id, **row} for clp_id, row in clp_configs.items()]}


@app.put("/clp-configs/{clp_id}")
def update_clp_config(clp_id: str, payload: ClpConfigUpdateRequest) -> dict:
    target = clp_configs.get(clp_id)
    if target is None:
        raise HTTPException(status_code=404, detail="CLP nao encontrado.")
    target.update(
        {
            "ip": payload.ip,
            "mask": payload.mask,
            "gateway": payload.gateway,
            "modbus_port": payload.modbus_port,
            "zones": payload.zones,
        }
    )
    device_monitor.update_network(device_id=clp_id, ip=payload.ip, port=payload.modbus_port)
    if clp_id == "clp-01":
        config.network.clp_ip = payload.ip
        config.network.modbus_port = payload.modbus_port
    _persist_runtime_state()
    return {"ok": True, "item": {"id": clp_id, **target}}


@app.get("/config/modbus-siren")
def get_modbus_siren_config() -> dict:
    return {
        "unit_id": config.siren.unit_id,
        "coil_address": config.siren.coil_address,
        "inverted_logic": config.siren.inverted_logic,
    }


@app.put("/config/modbus-siren")
def update_modbus_siren_config(payload: ModbusSirenConfigUpdateRequest) -> dict:
    config.siren.unit_id = payload.unit_id
    config.siren.coil_address = payload.coil_address
    config.siren.inverted_logic = payload.inverted_logic
    _persist_runtime_state()
    return {
        "ok": True,
        "item": {
            "unit_id": config.siren.unit_id,
            "coil_address": config.siren.coil_address,
            "inverted_logic": config.siren.inverted_logic,
        },
    }


@app.put("/devices/{device_id}/network")
def update_device_network(device_id: str, payload: DeviceNetworkUpdateRequest) -> dict:
    updated = device_monitor.update_network(device_id=device_id, ip=payload.ip, port=payload.port)
    if updated is None:
        raise HTTPException(status_code=404, detail="Dispositivo nao encontrado.")
    # Sincroniza os endpoints principais usados na automacao.
    if device_id == "sp-01":
        config.network.secure_point_ip = payload.ip
    if device_id == "clp-01":
        config.network.clp_ip = payload.ip
        if payload.port is not None:
            config.network.modbus_port = payload.port
    _persist_runtime_state()
    return {"ok": True, "item": updated}


@app.post("/simulate/zone-alert")
async def simulate_zone_alert(payload: ZoneAlertRequest) -> dict:
    event = ZoneEvent(
        zone_id=payload.zone_id,
        active=True,
        source="simulation",
        timestamp=datetime.now(timezone.utc),
    )
    result = await orchestrator.process_zone_event(event)
    return {
        "ok": result["modbus_ok"],
        "message": "Alerta simulado processado." if result["modbus_ok"] else "Alerta recebido, mas comando Modbus falhou.",
        "modbus_error": result["modbus_error"],
        "clp_feedback_siren_state": result["clp_feedback_siren_state"],
        "clp_feedback_error": result["clp_feedback_error"],
    }


@app.post("/simulate/zone-clear")
async def simulate_zone_clear(payload: ZoneAlertRequest) -> dict:
    event = ZoneEvent(
        zone_id=payload.zone_id,
        active=False,
        source="simulation",
        timestamp=datetime.now(timezone.utc),
    )
    result = await orchestrator.process_zone_event(event)
    return {
        "ok": result["modbus_ok"],
        "message": "Clear simulado processado." if result["modbus_ok"] else "Clear recebido, mas comando Modbus falhou.",
        "modbus_error": result["modbus_error"],
        "clp_feedback_siren_state": result["clp_feedback_siren_state"],
        "clp_feedback_error": result["clp_feedback_error"],
    }


@app.websocket("/ws/events")
async def ws_events(websocket: WebSocket) -> None:
    await event_hub.connect(websocket)
    try:
        while True:
            # Mantem socket vivo; opcionalmente pode tratar comandos da UI.
            await websocket.receive_text()
    except WebSocketDisconnect:
        await event_hub.disconnect(websocket)
