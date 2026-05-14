from dataclasses import dataclass, field
from datetime import datetime, timezone
import subprocess


@dataclass
class DeviceStatus:
    name: str
    device_type: str
    ip: str
    port: int | None = None
    operante: bool = False
    packets_in: int = 0
    packets_out: int = 0
    last_seen: datetime | None = None
    last_error: str | None = None


@dataclass
class DeviceMonitor:
    devices: dict[str, DeviceStatus] = field(default_factory=dict)

    def __post_init__(self) -> None:
        if self.devices:
            return
        # Assumindo 4 dispositivos de cada tipo na rede local.
        self.devices = {
            "sp-01": DeviceStatus("Security Point 01", "security_point", "192.168.0.1"),
            "sp-02": DeviceStatus("Security Point 02", "security_point", "192.168.0.2"),
            "sp-03": DeviceStatus("Security Point 03", "security_point", "192.168.0.3"),
            "sp-04": DeviceStatus("Security Point 04", "security_point", "192.168.0.4"),
            "clp-01": DeviceStatus("CLP 01", "clp", "192.168.0.6", 502),
            "clp-02": DeviceStatus("CLP 02", "clp", "192.168.0.7", 502),
            "clp-03": DeviceStatus("CLP 03", "clp", "192.168.0.8", 502),
            "clp-04": DeviceStatus("CLP 04", "clp", "192.168.0.9", 502),
        }

    def mark_security_traffic(self, source_ip: str | None = None) -> None:
        now = datetime.now(timezone.utc)
        if source_ip:
            target = next((d for d in self.devices.values() if d.ip == source_ip), None)
            if target:
                target.packets_out += 1
                target.operante = True
                target.last_seen = now
                target.last_error = None
                return
        primary = self.devices["sp-01"]
        primary.packets_out += 1
        primary.operante = True
        primary.last_seen = now
        primary.last_error = None

    def mark_clp_command(self, success: bool, error: str | None = None) -> None:
        now = datetime.now(timezone.utc)
        primary = self.devices["clp-01"]
        primary.packets_in += 1
        primary.last_seen = now
        primary.last_error = error

    @staticmethod
    def _ping(ip: str, timeout_ms: int = 700) -> bool:
        try:
            result = subprocess.run(
                ["ping", "-n", "1", "-w", str(timeout_ms), ip],
                capture_output=True,
                text=True,
                check=False,
            )
            return result.returncode == 0
        except Exception:
            return False

    def refresh_operational_status(self) -> None:
        for device in self.devices.values():
            device.operante = self._ping(device.ip)

    def snapshot(self) -> list[dict]:
        return [
            {
                "id": device_id,
                "name": device.name,
                "device_type": device.device_type,
                "ip": device.ip,
                "port": device.port,
                "operante": device.operante,
                "packets_in": device.packets_in,
                "packets_out": device.packets_out,
                "last_seen": device.last_seen,
                "last_error": device.last_error,
            }
            for device_id, device in self.devices.items()
        ]

    def update_network(self, device_id: str, ip: str, port: int | None) -> dict | None:
        target = self.devices.get(device_id)
        if target is None:
            return None
        target.ip = ip
        target.port = port
        return {
            "id": device_id,
            "name": target.name,
            "device_type": target.device_type,
            "ip": target.ip,
            "port": target.port,
            "operante": target.operante,
            "packets_in": target.packets_in,
            "packets_out": target.packets_out,
            "last_seen": target.last_seen,
            "last_error": target.last_error,
        }

    def apply_saved_network(self, items: list[dict]) -> None:
        for row in items:
            device_id = row.get("id")
            if not device_id or device_id not in self.devices:
                continue
            target = self.devices[device_id]
            ip = row.get("ip")
            port = row.get("port")
            if isinstance(ip, str) and ip.strip():
                target.ip = ip
            if isinstance(port, int) or port is None:
                target.port = port
