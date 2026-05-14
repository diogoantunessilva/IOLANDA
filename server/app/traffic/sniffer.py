from collections.abc import Callable

from scapy.all import IP, Raw, sniff

from ..models import ZoneEvent
from .packet_decoder import SecurePointPacketDecoder


class SecurePointSniffer:
    def __init__(
        self,
        source_ip: str,
        destination_ip: str,
        decoder: SecurePointPacketDecoder,
        on_event: Callable[[ZoneEvent], None],
    ):
        self._source_ip = source_ip
        self._destination_ip = destination_ip
        self._decoder = decoder
        self._on_event = on_event

    def start(self, iface: str | None = None) -> None:
        bpf_filter = f"host {self._source_ip} and host {self._destination_ip}"
        sniff(prn=self._handle_packet, filter=bpf_filter, store=False, iface=iface)

    def _handle_packet(self, packet) -> None:
        if IP not in packet or Raw not in packet:
            return
        payload: bytes = bytes(packet[Raw].load)
        decoded = self._decoder.decode(payload)
        if decoded is None:
            return
        event = ZoneEvent(zone_id=decoded.zone_id, active=decoded.active)
        self._on_event(event)
