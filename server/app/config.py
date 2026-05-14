from pydantic import BaseModel


class NetworkConfig(BaseModel):
    secure_point_ip: str = "192.168.0.1"
    server_ip: str = "192.168.0.254"
    clp_ip: str = "192.168.0.6"
    modbus_port: int = 502


class SirenConfig(BaseModel):
    coil_address: int = 0
    unit_id: int = 1
    inverted_logic: bool = False


class AppConfig(BaseModel):
    network: NetworkConfig = NetworkConfig()
    siren: SirenConfig = SirenConfig()


config = AppConfig()
