from pymodbus.client import ModbusTcpClient

from .config import AppConfig


class ClpModbusGateway:
    def __init__(self, app_config: AppConfig):
        self._cfg = app_config

    def _write_coil_compat(self, client: ModbusTcpClient, address: int, value: bool):
        # Compatibilidade entre versoes do pymodbus:
        # algumas usam device_id, outras slave/unit.
        unit_id = self._cfg.siren.unit_id
        for kwargs in (
            {"device_id": unit_id},
            {"slave": unit_id},
            {"unit": unit_id},
        ):
            try:
                return client.write_coil(address=address, value=value, **kwargs)
            except TypeError:
                continue
        raise TypeError("Nao foi possivel enviar write_coil com os parametros de unit id suportados.")

    def _read_coils_compat(self, client: ModbusTcpClient, address: int, count: int):
        unit_id = self._cfg.siren.unit_id
        for kwargs in (
            {"device_id": unit_id},
            {"slave": unit_id},
            {"unit": unit_id},
        ):
            try:
                return client.read_coils(address=address, count=count, **kwargs)
            except TypeError:
                continue
        raise TypeError("Nao foi possivel enviar read_coils com os parametros de unit id suportados.")

    def _write_siren(self, value: bool) -> None:
        wire_value = not value if self._cfg.siren.inverted_logic else value
        client = ModbusTcpClient(
            host=self._cfg.network.clp_ip,
            port=self._cfg.network.modbus_port,
            timeout=2,
        )
        try:
            if not client.connect():
                raise ConnectionError(
                    f"Nao foi possivel conectar ao CLP {self._cfg.network.clp_ip}:{self._cfg.network.modbus_port}"
                )
            result = self._write_coil_compat(
                client=client,
                address=self._cfg.siren.coil_address,
                value=wire_value,
            )
            if result.isError():
                raise RuntimeError(f"Erro Modbus ao escrever coil da sirene: {result}")
        finally:
            client.close()

    def activate_siren(self) -> None:
        self._write_siren(True)

    def deactivate_siren(self) -> None:
        self._write_siren(False)

    def read_siren_state(self) -> bool:
        client = ModbusTcpClient(
            host=self._cfg.network.clp_ip,
            port=self._cfg.network.modbus_port,
            timeout=2,
        )
        try:
            if not client.connect():
                raise ConnectionError(
                    f"Nao foi possivel conectar ao CLP {self._cfg.network.clp_ip}:{self._cfg.network.modbus_port}"
                )
            result = self._read_coils_compat(
                client=client,
                address=self._cfg.siren.coil_address,
                count=1,
            )
            if result.isError():
                raise RuntimeError(f"Erro Modbus ao ler coil da sirene: {result}")
            wire_state = bool(result.bits[0])
            return (not wire_state) if self._cfg.siren.inverted_logic else wire_state
        finally:
            client.close()
