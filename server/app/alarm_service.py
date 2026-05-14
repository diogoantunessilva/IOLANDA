from datetime import timezone

from .event_hub import EventHub
from .models import RuntimeState, ZoneEvent
from .modbus_client import ClpModbusGateway
from .device_monitor import DeviceMonitor
from .config import config


class AlarmOrchestrator:
    def __init__(
        self, modbus: ClpModbusGateway, event_hub: EventHub, device_monitor: DeviceMonitor
    ):
        self._modbus = modbus
        self._event_hub = event_hub
        self._device_monitor = device_monitor
        self.state = RuntimeState()
        self.zone_sirens: dict[int, bool] = {zone: False for zone in range(1, 9)}
        self.packet_logs: list[dict] = []
        self.clp_feedback_siren_state: bool | None = None

    def _append_packet_log(
        self,
        protocol: str,
        source_ip: str,
        source_port: int,
        destination_ip: str,
        destination_port: int,
        direction: str,
        bytes_size: int,
        outcome: str = "OK",
        error: str | None = None,
    ) -> None:
        from datetime import datetime

        entry = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "protocol": protocol,
            "source_ip": source_ip,
            "source_port": source_port,
            "destination_ip": destination_ip,
            "destination_port": destination_port,
            "direction": direction,
            "bytes": bytes_size,
            "outcome": outcome,
            "error": error,
        }
        self.packet_logs.insert(0, entry)
        self.packet_logs = self.packet_logs[:500]

    async def process_zone_event(self, event: ZoneEvent) -> dict:
        self.state.last_zone_id = event.zone_id
        self.state.last_event_at = event.timestamp
        self._device_monitor.mark_security_traffic()
        self._append_packet_log(
            protocol="SP",
            source_ip=config.network.secure_point_ip,
            source_port=5500,
            destination_ip=config.network.server_ip,
            destination_port=8000,
            direction="RX",
            bytes_size=64,
        )
        if event.zone_id in self.zone_sirens:
            self.zone_sirens[event.zone_id] = event.active

        modbus_error = None
        modbus_ok = False
        clp_feedback_error = None
        if event.active:
            try:
                self._modbus.activate_siren()
                self.state.siren_active = True
                self._device_monitor.mark_clp_command(success=True)
                modbus_ok = True
                self._append_packet_log(
                    protocol="MODBUS",
                    source_ip=config.network.server_ip,
                    source_port=58000,
                    destination_ip=config.network.clp_ip,
                    destination_port=config.network.modbus_port,
                    direction="TX",
                    bytes_size=12,
                )
            except Exception as exc:
                modbus_error = str(exc)
                self._device_monitor.mark_clp_command(success=False, error=modbus_error)
                self._append_packet_log(
                    protocol="MODBUS",
                    source_ip=config.network.server_ip,
                    source_port=58000,
                    destination_ip=config.network.clp_ip,
                    destination_port=config.network.modbus_port,
                    direction="TX",
                    bytes_size=12,
                    outcome="ERROR",
                    error=modbus_error,
                )
        else:
            try:
                self._modbus.deactivate_siren()
                self.state.siren_active = False
                self._device_monitor.mark_clp_command(success=True)
                modbus_ok = True
                self._append_packet_log(
                    protocol="MODBUS",
                    source_ip=config.network.server_ip,
                    source_port=58000,
                    destination_ip=config.network.clp_ip,
                    destination_port=config.network.modbus_port,
                    direction="TX",
                    bytes_size=12,
                )
            except Exception as exc:
                modbus_error = str(exc)
                self._device_monitor.mark_clp_command(success=False, error=modbus_error)
                self._append_packet_log(
                    protocol="MODBUS",
                    source_ip=config.network.server_ip,
                    source_port=58000,
                    destination_ip=config.network.clp_ip,
                    destination_port=config.network.modbus_port,
                    direction="TX",
                    bytes_size=12,
                    outcome="ERROR",
                    error=modbus_error,
                )

        if modbus_ok:
            try:
                self.clp_feedback_siren_state = self._modbus.read_siren_state()
            except Exception as exc:
                clp_feedback_error = str(exc)
        else:
            self.clp_feedback_siren_state = None

        await self._event_hub.publish(
            {
                "type": "zone_event",
                "zone_id": event.zone_id,
                "active": event.active,
                "source": event.source,
                "siren_active": self.state.siren_active,
                "timestamp": event.timestamp,
                "modbus_error": modbus_error,
                "zone_sirens": self.zone_sirens,
                "packet_log": self.packet_logs[0] if self.packet_logs else None,
                "clp_feedback_siren_state": self.clp_feedback_siren_state,
                "clp_feedback_error": clp_feedback_error,
            }
        )
        return {
            "modbus_ok": modbus_ok,
            "modbus_error": modbus_error,
            "clp_feedback_siren_state": self.clp_feedback_siren_state,
            "clp_feedback_error": clp_feedback_error,
        }
