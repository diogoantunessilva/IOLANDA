import asyncio

from pymodbus.datastore import ModbusSequentialDataBlock, ModbusServerContext
from datetime import datetime

try:
    # pymodbus mais novo
    from pymodbus.datastore import ModbusDeviceContext as _DeviceContext
except Exception:
    # compatibilidade com versoes onde o nome e ModbusSlaveContext
    from pymodbus.datastore import ModbusSlaveContext as _DeviceContext


def run_mock_clp(host: str = "0.0.0.0", port: int = 5020) -> None:
    # Coil 0 inicia em False (0). Seu sistema escreve 1 para ligar e 0 para desligar.
    class LoggingDataBlock(ModbusSequentialDataBlock):
        def setValues(self, address, values):
            super().setValues(address, values)
            print(f"[MOCK CLP] {datetime.now().isoformat()} write coil addr={address} values={values}")

    coils = LoggingDataBlock(0, [0] * 100)
    device_context = _DeviceContext(co=coils)
    try:
        context = ModbusServerContext(devices={1: device_context}, single=False)
    except TypeError:
        context = ModbusServerContext(slaves={1: device_context}, single=False)

    print(f"[MOCK CLP] Subindo servidor Modbus TCP em {host}:{port} (slave/device id = 1)")
    print("[MOCK CLP] Coil de teste: address 0")
    try:
        # pymodbus 3.x (async)
        from pymodbus.server import StartAsyncTcpServer

        async def _serve() -> None:
            await StartAsyncTcpServer(context=context, address=(host, port))

        asyncio.run(_serve())
    except Exception:
        # fallback compatibilidade
        from pymodbus.server import StartTcpServer

        StartTcpServer(context=context, address=(host, port))


if __name__ == "__main__":
    run_mock_clp()
