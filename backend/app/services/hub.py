import time


class Client:
    def __init__(self, cid: str, send, kind: str = "window", name: str = ""):
        self.id = cid
        self.send = send
        self.kind = kind
        self.name = name
        self.docs: set[str] = set()
        self.active: str | None = None
        self.seen = time.monotonic()
        self.agents = False
        self.away = False
        self.pending: set[str] = set()
        self.drop = lambda: None


class Hub:
    def __init__(self):
        self.clients: dict[str, Client] = {}
        self.agents: dict[str, float] = {}
        self.agent_keys: dict[str, str] = {}

    def seen_agent(self, name: str, key: str | None = None) -> bool:
        name = str(name or "").strip()
        if not name:
            return False
        fresh = name not in self.agents
        self.agents[name] = time.time()
        if key:
            if len(self.agent_keys) > 500:
                self.agent_keys.pop(next(iter(self.agent_keys)))
            self.agent_keys[key] = name
        return fresh

    def agent_names(self) -> list[str]:
        return sorted(self.agents, key=lambda n: -self.agents[n])[:12]

    async def broadcast(self, doc: str, message: dict, skip: str | None = None) -> None:
        for c in list(self.clients.values()):
            if doc in c.docs and c.id != skip:
                try:
                    await c.send(message)
                except Exception:
                    self.clients.pop(c.id, None)

    async def broadcast_all(self, message: dict) -> None:
        for c in list(self.clients.values()):
            try:
                await c.send(message)
            except Exception:
                self.clients.pop(c.id, None)


HUB = Hub()
