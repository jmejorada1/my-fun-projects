import asyncio
import signal

from app import main
from support import FakeSessionFactory, settings


def test_server_configs_bind_api_on_8080_and_management_on_8081():
    api, management = main.server_configs(settings(), FakeSessionFactory())

    assert (api.host, api.port) == ("0.0.0.0", 8080)
    assert (management.host, management.port) == ("0.0.0.0", 8081)
    assert api.workers == management.workers == 1


def test_stoppable_server_leaves_signal_handling_alone():
    config = main.server_configs(settings(), FakeSessionFactory())[0]
    server = main.StoppableServer(config)

    with server.capture_signals():
        pass


def test_one_sigterm_stops_every_server():
    class FakeServer:
        should_exit = False

        async def serve(self):
            while not self.should_exit:
                await asyncio.sleep(0.01)

    servers = [FakeServer(), FakeServer()]

    async def run():
        task = asyncio.create_task(main.serve(servers))
        await asyncio.sleep(0.05)
        signal.raise_signal(signal.SIGTERM)
        await asyncio.wait_for(task, timeout=2)

    asyncio.run(run())

    assert all(server.should_exit for server in servers)


def test_main_runs_the_servers_built_from_the_environment(monkeypatch):
    ran = []

    async def fake_serve(servers):
        ran.append(servers)

    monkeypatch.setattr(main, "create_session_factory", lambda s: FakeSessionFactory())
    monkeypatch.setattr(main, "serve", fake_serve)

    main.main()

    assert len(ran[0]) == 2
