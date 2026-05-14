from dataclasses import dataclass, field
from datetime import datetime, timezone


@dataclass
class ZoneEvent:
    zone_id: int
    active: bool
    source: str = "secure_point"
    timestamp: datetime = field(default_factory=lambda: datetime.now(timezone.utc))


@dataclass
class RuntimeState:
    siren_active: bool = False
    last_zone_id: int | None = None
    last_event_at: datetime | None = None
