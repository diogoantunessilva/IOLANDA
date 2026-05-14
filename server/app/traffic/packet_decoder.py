from dataclasses import dataclass


@dataclass
class DecodedPacket:
    zone_id: int
    active: bool
    event_type: str


class SecurePointPacketDecoder:
    """
    Decoder de protocolo do Secure Point.
    Esta implementacao e um placeholder: o parser real depende da engenharia do pacote.
    """

    def decode(self, payload: bytes) -> DecodedPacket | None:
        # TODO: substituir pela regra real apos analise do trafego.
        # Exemplo de protocolo hipotetico:
        # payload[0] == 0xAA -> alerta
        # payload[1] == zone_id
        # payload[2] == 0x01 ativa / 0x00 clear
        if len(payload) < 3:
            return None
        if payload[0] != 0xAA:
            return None

        zone_id = int(payload[1])
        active = payload[2] == 0x01
        event_type = "zone_alert" if active else "zone_clear"
        return DecodedPacket(zone_id=zone_id, active=active, event_type=event_type)
