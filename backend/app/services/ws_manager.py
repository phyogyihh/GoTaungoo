import asyncio
from datetime import datetime, timezone
from typing import Any, Dict, Iterable, List, Set

from fastapi import WebSocket


class ConnectionManager:
    """
    Manages authenticated WebSocket connections keyed by user_id.
    Supports multiple tabs/devices per user and safe broadcasting from
    either async routes or sync service helpers.
    """

    def __init__(self) -> None:
        self._connections: Dict[int, Set[WebSocket]] = {}
        self._lock = asyncio.Lock()

    async def connect(self, user_id: int, websocket: WebSocket) -> None:
        await websocket.accept()
        async with self._lock:
            self._connections.setdefault(user_id, set()).add(websocket)

    async def disconnect(self, user_id: int, websocket: WebSocket) -> None:
        async with self._lock:
            conns = self._connections.get(user_id)
            if conns:
                conns.discard(websocket)
                if not conns:
                    self._connections.pop(user_id, None)

    async def send_to_user(self, user_id: int, event_type: str, data: Dict[str, Any]) -> None:
        payload = {
            "type": event_type,
            "data": data,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        async with self._lock:
            targets: List[WebSocket] = list(self._connections.get(user_id, set()))

        stale: List[WebSocket] = []
        for ws in targets:
            try:
                await ws.send_json(payload)
            except Exception:
                stale.append(ws)

        if stale:
            async with self._lock:
                conns = self._connections.get(user_id)
                if conns:
                    for ws in stale:
                        conns.discard(ws)
                    if not conns:
                        self._connections.pop(user_id, None)

    async def send_to_users(
        self, user_ids: Iterable[int], event_type: str, data: Dict[str, Any]
    ) -> None:
        unique_ids = {uid for uid in user_ids if uid is not None}
        if not unique_ids:
            return
        await asyncio.gather(
            *(self.send_to_user(uid, event_type, data) for uid in unique_ids),
            return_exceptions=True,
        )

    def active_user_count(self) -> int:
        return len(self._connections)


ws_manager = ConnectionManager()
