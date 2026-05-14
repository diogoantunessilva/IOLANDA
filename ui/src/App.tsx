import { useEffect, useMemo, useState } from "react";

type AlarmEvent = {
  type: string;
  zone_id: number;
  active: boolean;
  source: string;
  siren_active: boolean;
  timestamp: string;
  zone_sirens?: Record<string, boolean>;
  packet_log?: PacketLogItem | null;
  clp_feedback_siren_state?: boolean | null;
};

type RuntimeState = {
  siren_active: boolean;
  last_zone_id: number | null;
  last_event_at: string | null;
  zone_sirens?: Record<string, boolean>;
  clp_feedback_siren_state?: boolean | null;
};

type DeviceItem = {
  id: string;
  name: string;
  device_type: "security_point" | "clp";
  ip: string;
  port: number | null;
  operante: boolean;
  packets_in: number;
  packets_out: number;
  last_seen: string | null;
  last_error: string | null;
};
type PacketLogItem = {
  timestamp: string;
  protocol: string;
  source_ip: string;
  source_port: number;
  destination_ip: string;
  destination_port: number;
  direction: "RX" | "TX";
  bytes: number;
};
type ClpConfigItem = {
  id: string;
  name: string;
  ip: string;
  mask: string;
  gateway: string;
  modbus_port: number;
  zones: string;
};
type SimulateResponse = {
  ok: boolean;
  message: string;
  modbus_error?: string | null;
  clp_feedback_siren_state?: boolean | null;
};

const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.trim() ?? "";
const WS_URL =
  (import.meta.env.VITE_WS_URL as string | undefined)?.trim() ??
  (API_BASE ? API_BASE.replace(/^http/, "ws") + "/ws/events" : "");
const MAP_IMAGE_URL = "/mapa-zonas.png";
const IS_DEMO = API_BASE === "";

const ZONES = [
  { id: 1, label: "ZONA 01", top: "84%", left: "56%" },
  { id: 2, label: "ZONA 02", top: "46%", left: "11%" },
  { id: 3, label: "ZONA 03", top: "28%", left: "4%" },
  { id: 4, label: "ZONA 04", top: "18%", left: "39%" },
  { id: 5, label: "ZONA 05", top: "8%", left: "58%" },
  { id: 6, label: "ZONA 06", top: "25%", left: "76%" },
  { id: 7, label: "ZONA 07", top: "47%", left: "92%" },
  { id: 8, label: "ZONA 08", top: "69%", left: "89%" }
] as const;

export function App() {
  const [tab, setTab] = useState<"painel" | "dispositivos" | "rede" | "mapa" | "log" | "clp_cfg">("painel");
  const [state, setState] = useState<RuntimeState>({
    siren_active: false,
    last_zone_id: null,
    last_event_at: null
  });
  const [events, setEvents] = useState<AlarmEvent[]>([]);
  const [devices, setDevices] = useState<DeviceItem[]>([]);
  const [zoneInput, setZoneInput] = useState<number>(1);
  const [formByDevice, setFormByDevice] = useState<Record<string, { ip: string; port: string }>>({});
  const [saveMessage, setSaveMessage] = useState<string>("");
  const [devicesError, setDevicesError] = useState<string>("");
  const [modbusForm, setModbusForm] = useState<{ unit_id: string; coil_address: string; inverted_logic: boolean }>({
    unit_id: "1",
    coil_address: "0",
    inverted_logic: false
  });
  const [modbusMessage, setModbusMessage] = useState<string>("");
  const [packetLogs, setPacketLogs] = useState<PacketLogItem[]>([]);
  const [logSearch, setLogSearch] = useState<string>("");
  const [protocolFilter, setProtocolFilter] = useState<string>("ALL");
  const [clpConfigs, setClpConfigs] = useState<ClpConfigItem[]>([]);
  const [clpMessage, setClpMessage] = useState<string>("");
  const [commandMessage, setCommandMessage] = useState<string>("");

  useEffect(() => {
    if (IS_DEMO) {
      setState({
        siren_active: false,
        last_zone_id: null,
        last_event_at: null,
        zone_sirens: { "1": false, "2": false, "3": false, "4": false, "5": false, "6": false, "7": false, "8": false },
        clp_feedback_siren_state: null
      });
      setDevices([
        { id: "sp-01", name: "Security Point 01", device_type: "security_point", ip: "192.168.0.1", port: null, operante: true, packets_in: 0, packets_out: 12, last_seen: "-", last_error: null },
        { id: "clp-01", name: "CLP 01", device_type: "clp", ip: "192.168.0.6", port: 502, operante: true, packets_in: 8, packets_out: 0, last_seen: "-", last_error: null }
      ]);
      setPacketLogs([
        { timestamp: new Date().toISOString(), protocol: "SP", source_ip: "192.168.0.1", source_port: 5500, destination_ip: "192.168.0.254", destination_port: 8000, direction: "RX", bytes: 64 },
        { timestamp: new Date().toISOString(), protocol: "MODBUS", source_ip: "192.168.0.254", source_port: 58000, destination_ip: "192.168.0.6", destination_port: 502, direction: "TX", bytes: 12 }
      ]);
      setClpConfigs([
        { id: "clp-01", name: "CLP 01", ip: "192.168.0.6", mask: "255.255.255.0", gateway: "192.168.0.254", modbus_port: 502, zones: "1,2" },
        { id: "clp-02", name: "CLP 02", ip: "192.168.0.7", mask: "255.255.255.0", gateway: "192.168.0.254", modbus_port: 502, zones: "3,4" }
      ]);
      setModbusForm({ unit_id: "1", coil_address: "0", inverted_logic: false });
      return;
    }

    fetch(`${API_BASE}/state`)
      .then((r) => r.json())
      .then((data: RuntimeState) => setState(data))
      .catch(() => undefined);
    fetch(`${API_BASE}/config/modbus-siren`)
      .then((r) => r.json())
      .then((cfg: { unit_id: number; coil_address: number; inverted_logic: boolean }) =>
        setModbusForm({
          unit_id: String(cfg.unit_id),
          coil_address: String(cfg.coil_address),
          inverted_logic: cfg.inverted_logic
        })
      )
      .catch(() => undefined);
    fetch(`${API_BASE}/packet-logs`)
      .then((r) => r.json())
      .then((payload: { items: PacketLogItem[] }) => setPacketLogs(payload.items))
      .catch(() => undefined);
    fetch(`${API_BASE}/clp-configs`)
      .then((r) => r.json())
      .then((payload: { items: ClpConfigItem[] }) => setClpConfigs(payload.items))
      .catch(() => undefined);

    const loadDevices = () =>
      fetch(`${API_BASE}/devices`)
        .then((r) => {
          if (!r.ok) {
            throw new Error(`Falha HTTP ${r.status} ao buscar dispositivos`);
          }
          return r.json();
        })
        .then((payload: { items: DeviceItem[] }) => {
          setDevicesError("");
          setDevices(payload.items);
          setFormByDevice((previous) => {
            const next = { ...previous };
            for (const item of payload.items) {
              if (!next[item.id]) {
                next[item.id] = { ip: item.ip, port: item.port ? String(item.port) : "" };
              }
            }
            return next;
          });
        })
        .catch((err: Error) => {
          setDevices([]);
          setDevicesError(`Nao foi possivel carregar dispositivos: ${err.message}`);
        });
    void loadDevices();

    const ws = new WebSocket(WS_URL);
    ws.onmessage = (message) => {
      const payload = JSON.parse(message.data) as AlarmEvent;
      setEvents((previous) => [payload, ...previous].slice(0, 20));
      setState((previous) => ({
        ...previous,
        siren_active: payload.siren_active,
        last_zone_id: payload.zone_id,
        last_event_at: payload.timestamp,
        zone_sirens: payload.zone_sirens as Record<string, boolean> | undefined,
        clp_feedback_siren_state: payload.clp_feedback_siren_state ?? previous.clp_feedback_siren_state
      }));
      if (payload.packet_log) {
        setPacketLogs((previous) => [payload.packet_log as PacketLogItem, ...previous].slice(0, 500));
      }
      void loadDevices();
    };

    const poll = setInterval(() => void loadDevices(), 1000);
    const ping = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send("ping");
      }
    }, 15000);

    return () => {
      clearInterval(poll);
      clearInterval(ping);
      ws.close();
    };
  }, []);

  const sirenLabel = useMemo(
    () => (state.siren_active ? "SIRENE ATIVA" : "sirene parada"),
    [state.siren_active]
  );
  const totalPackets = useMemo(
    () => devices.reduce((acc, item) => acc + item.packets_in + item.packets_out, 0),
    [devices]
  );
  const onlineDevices = useMemo(
    () => devices.filter((item) => item.operante).length,
    [devices]
  );
  const filteredPacketLogs = useMemo(() => {
    return packetLogs.filter((item) => {
      const okProtocol = protocolFilter === "ALL" || item.protocol === protocolFilter;
      const text = `${item.source_ip}:${item.source_port} ${item.destination_ip}:${item.destination_port} ${item.protocol}`.toLowerCase();
      const okSearch = logSearch.trim() === "" || text.includes(logSearch.toLowerCase());
      return okProtocol && okSearch;
    });
  }, [packetLogs, protocolFilter, logSearch]);

  const trigger = async (active: boolean) => {
    // Atualizacao otimista para refletir acao manual imediatamente na UI.
    setState((previous) => ({
      ...previous,
      last_zone_id: zoneInput,
      zone_sirens: {
        ...(previous.zone_sirens ?? {}),
        [String(zoneInput)]: active
      }
    }));

    if (IS_DEMO) {
      setCommandMessage(`Modo portfolio: comando ${active ? "ALERTA" : "CLEAR"} simulado.`);
      return;
    }
    const endpoint = active ? "zone-alert" : "zone-clear";
    const response = await fetch(`${API_BASE}/simulate/${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ zone_id: zoneInput })
    });
    const result = (await response.json()) as SimulateResponse;
    setCommandMessage(
      result.ok
        ? `${result.message} Feedback CLP: ${result.clp_feedback_siren_state ? "LIGADO" : "DESLIGADO"}`
        : `${result.message} Erro: ${result.modbus_error ?? "desconhecido"}`
    );
  };

  const saveNetwork = async (deviceId: string) => {
    if (IS_DEMO) {
      setSaveMessage(`Modo portfolio: configuracao de ${deviceId} simulada.`);
      return;
    }
    const form = formByDevice[deviceId];
    if (!form) return;
    const port = form.port.trim() === "" ? null : Number(form.port);
    const response = await fetch(`${API_BASE}/devices/${deviceId}/network`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ip: form.ip.trim(), port })
    });
    if (!response.ok) {
      setSaveMessage(`Falha ao salvar configuracao de ${deviceId}.`);
      return;
    }
    setSaveMessage(`Configuracao de ${deviceId} salva com sucesso.`);
    const data = await fetch(`${API_BASE}/devices`).then((r) => r.json());
    setDevices(data.items as DeviceItem[]);
  };

  const reloadDevices = async () => {
    if (IS_DEMO) return;
    try {
      const response = await fetch(`${API_BASE}/devices`);
      if (!response.ok) {
        throw new Error(`Falha HTTP ${response.status}`);
      }
      const data = (await response.json()) as { items: DeviceItem[] };
      setDevices(data.items);
      setDevicesError("");
    } catch (err) {
      const message = err instanceof Error ? err.message : "erro desconhecido";
      setDevicesError(`Nao foi possivel carregar dispositivos: ${message}`);
    }
  };
  const saveModbusConfig = async () => {
    if (IS_DEMO) {
      setModbusMessage("Modo portfolio: parametros Modbus simulados.");
      return;
    }
    const response = await fetch(`${API_BASE}/config/modbus-siren`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        unit_id: Number(modbusForm.unit_id),
        coil_address: Number(modbusForm.coil_address),
        inverted_logic: modbusForm.inverted_logic
      })
    });
    if (!response.ok) {
      setModbusMessage("Falha ao salvar parametros Modbus da sirene.");
      return;
    }
    setModbusMessage("Parametros Modbus salvos com sucesso.");
  };
  const saveClpConfig = async (item: ClpConfigItem) => {
    if (IS_DEMO) {
      setClpMessage(`Modo portfolio: ${item.name} simulado.`);
      return;
    }
    const response = await fetch(`${API_BASE}/clp-configs/${item.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ip: item.ip,
        mask: item.mask,
        gateway: item.gateway,
        modbus_port: Number(item.modbus_port),
        zones: item.zones
      })
    });
    if (!response.ok) {
      setClpMessage(`Falha ao salvar ${item.name}.`);
      return;
    }
    setClpMessage(`${item.name} salvo com sucesso.`);
  };

  return (
    <main className="layout">
      <section className="panel tabs">
        <button
          className={tab === "painel" ? "tab active-tab" : "tab"}
          onClick={() => setTab("painel")}
        >
          Painel
        </button>
        <button
          className={tab === "dispositivos" ? "tab active-tab" : "tab"}
          onClick={() => setTab("dispositivos")}
        >
          Dispositivos
        </button>
        <button
          className={tab === "rede" ? "tab active-tab" : "tab"}
          onClick={() => setTab("rede")}
        >
          Configuracao de Rede
        </button>
        <button
          className={tab === "mapa" ? "tab active-tab" : "tab"}
          onClick={() => setTab("mapa")}
        >
          Mapa
        </button>
        <button
          className={tab === "log" ? "tab active-tab" : "tab"}
          onClick={() => setTab("log")}
        >
          Log
        </button>
        <button
          className={tab === "clp_cfg" ? "tab active-tab" : "tab"}
          onClick={() => setTab("clp_cfg")}
        >
          Config CLP
        </button>
      </section>

      {tab === "painel" && (
        <>
      <section className="panel hero">
        <h1>FFT Alarm Manager</h1>
        {IS_DEMO && <p>Modo Portfolio: sem backend conectado</p>}
        <p>Monitoramento em tempo real: Security Point (FFT) {"->"} Servidor {"->"} CLP (Modbus 502)</p>
        <strong className={state.siren_active ? "active" : "idle"}>{sirenLabel}</strong>
      </section>

      <section className="panel kpis">
        <article>
          <h3>Total Pacotes</h3>
          <p>{totalPackets}</p>
        </article>
        <article>
          <h3>Dispositivos Online</h3>
          <p>{onlineDevices}</p>
        </article>
        <article>
          <h3>Ultima Zona</h3>
          <p>{state.last_zone_id ?? "-"}</p>
        </article>
        <article>
          <h3>Eventos</h3>
          <p>{events.length}</p>
        </article>
      </section>

      <section className="panel siren-zones">
        <h2>Status das 08 Sirenes</h2>
        <div className="zone-groups">
          <div className="zone-group">
            <h3>Grupo A (Zonas 01 a 04)</h3>
            <div className="zone-status-grid">
              {Array.from({ length: 4 }).map((_, index) => {
                const zone = index + 1;
                const active = Boolean(state.zone_sirens?.[String(zone)]);
                return (
                  <article key={`zs-a-${zone}`} className={active ? "zone-card zone-card-on" : "zone-card zone-card-off"}>
                    <h3>ZONA {String(zone).padStart(2, "0")}</h3>
                    <p>{active ? "ATIVA" : "PARADA"}</p>
                  </article>
                );
              })}
            </div>
          </div>
          <div className="zone-group">
            <h3>Grupo B (Zonas 05 a 08)</h3>
            <div className="zone-status-grid">
              {Array.from({ length: 4 }).map((_, index) => {
                const zone = index + 5;
                const active = Boolean(state.zone_sirens?.[String(zone)]);
                return (
                  <article key={`zs-b-${zone}`} className={active ? "zone-card zone-card-on" : "zone-card zone-card-off"}>
                    <h3>ZONA {String(zone).padStart(2, "0")}</h3>
                    <p>{active ? "ATIVA" : "PARADA"}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <section className="panel controls">
        <h2>Simulacao de Zona</h2>
        {commandMessage && <p>{commandMessage}</p>}
        <label>
          Zona
          <input
            type="number"
            min={1}
            value={zoneInput}
            onChange={(e) => setZoneInput(Number(e.target.value))}
          />
        </label>
        <div className="actions">
          <button onClick={() => void trigger(true)}>Disparar Alerta</button>
          <button className="secondary" onClick={() => void trigger(false)}>
            Reconhecer/Pausar
          </button>
        </div>
      </section>

      <section className="panel status">
        <h2>Estado Atual</h2>
        <p>Ultima zona: {state.last_zone_id ?? "-"}</p>
        <p>Ultimo evento: {state.last_event_at ?? "-"}</p>
        <p>
          Feedback real CLP (coil):{" "}
          {state.clp_feedback_siren_state == null
            ? "-"
            : state.clp_feedback_siren_state
              ? "LIGADO"
              : "DESLIGADO"}
        </p>
      </section>

      <section className="panel log">
        <h2>Eventos Recentes</h2>
        <ul>
          {events.map((event, index) => (
            <li key={`${event.timestamp}-${index}`}>
              [{event.timestamp}] zona {event.zone_id} {"->"}{" "}
              {event.active ? "ALERTA" : "CLEAR"} ({event.source})
            </li>
          ))}
        </ul>
      </section>
        </>
      )}

      {tab === "dispositivos" && (
        <section className="panel devices">
          <h2>Monitoramento de Dispositivos</h2>
          {devicesError && (
            <p>
              {devicesError} <button onClick={() => void reloadDevices()}>Tentar novamente</button>
            </p>
          )}
          <table>
            <thead>
              <tr>
                <th>Nome</th>
                <th>Tipo</th>
                <th>IP</th>
                <th>Operante</th>
                <th>Trafego IN</th>
                <th>Trafego OUT</th>
                <th>Ultimo contato</th>
              </tr>
            </thead>
            <tbody>
              {devices.map((device) => (
                <tr key={device.id}>
                  <td>{device.name}</td>
                  <td>{device.device_type}</td>
                  <td>{device.ip}{device.port ? `:${device.port}` : ""}</td>
                  <td className={device.operante ? "operante-sim" : "operante-nao"}>
                    {device.operante ? "SIM" : "NAO"}
                  </td>
                  <td>{device.packets_in}</td>
                  <td>{device.packets_out}</td>
                  <td>{device.last_seen ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {tab === "rede" && (
        <section className="panel devices">
          <h2>Configuracao de Rede</h2>
          {saveMessage && <p>{saveMessage}</p>}
          {modbusMessage && <p>{modbusMessage}</p>}
          {devicesError && (
            <p>
              {devicesError} <button onClick={() => void reloadDevices()}>Tentar novamente</button>
            </p>
          )}
          <h3>Parametros Modbus da Sirene</h3>
          <div className="modbus-config">
            <label>
              Slave ID
              <input
                value={modbusForm.unit_id}
                onChange={(e) => setModbusForm((p) => ({ ...p, unit_id: e.target.value }))}
              />
            </label>
            <label>
              Coil da Sirene
              <input
                value={modbusForm.coil_address}
                onChange={(e) => setModbusForm((p) => ({ ...p, coil_address: e.target.value }))}
              />
            </label>
            <label>
              Logica invertida
              <input
                type="checkbox"
                checked={modbusForm.inverted_logic}
                onChange={(e) => setModbusForm((p) => ({ ...p, inverted_logic: e.target.checked }))}
              />
            </label>
            <button onClick={() => void saveModbusConfig()}>Salvar Modbus</button>
          </div>
          <table>
            <thead>
              <tr>
                <th>Dispositivo</th>
                <th>Tipo</th>
                <th>IP</th>
                <th>Porta</th>
                <th>Acao</th>
              </tr>
            </thead>
            <tbody>
              {devices.map((device) => (
                <tr key={`cfg-${device.id}`}>
                  <td>{device.name}</td>
                  <td>{device.device_type}</td>
                  <td>
                    <input
                      value={formByDevice[device.id]?.ip ?? device.ip}
                      onChange={(e) =>
                        setFormByDevice((previous) => ({
                          ...previous,
                          [device.id]: {
                            ip: e.target.value,
                            port: previous[device.id]?.port ?? (device.port ? String(device.port) : "")
                          }
                        }))
                      }
                    />
                  </td>
                  <td>
                    <input
                      value={formByDevice[device.id]?.port ?? (device.port ? String(device.port) : "")}
                      onChange={(e) =>
                        setFormByDevice((previous) => ({
                          ...previous,
                          [device.id]: {
                            ip: previous[device.id]?.ip ?? device.ip,
                            port: e.target.value
                          }
                        }))
                      }
                    />
                  </td>
                  <td>
                    <button onClick={() => void saveNetwork(device.id)}>Salvar</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {tab === "mapa" && (
        <section className="panel map-panel">
          <h2>Mapa de Zonas</h2>
          <p>
            Coloque sua imagem em <code>ui/public/mapa-zonas.png</code> para usar o fundo real.
            A zona em alarme fica destacada em vermelho.
          </p>
          <div className="zone-map-wrap">
            <img
              className="zone-map"
              src={MAP_IMAGE_URL}
              alt="Mapa de zonas"
              onError={(event) => {
                event.currentTarget.style.display = "none";
              }}
            />
            {ZONES.map((zone) => {
              const isActive = state.last_zone_id === zone.id && state.siren_active;
              return (
                <button
                  key={zone.id}
                  className={isActive ? "zone-pin zone-pin-active" : "zone-pin"}
                  style={{ top: zone.top, left: zone.left }}
                  onClick={() => setZoneInput(zone.id)}
                >
                  {zone.label}
                </button>
              );
            })}
          </div>
          <div className="actions">
            <button onClick={() => void trigger(true)}>Disparar Alerta da Zona Selecionada ({zoneInput})</button>
            <button className="secondary" onClick={() => void trigger(false)}>
              Limpar/Reconhecer Zona ({zoneInput})
            </button>
          </div>
        </section>
      )}

      {tab === "log" && (
        <section className="panel log-stream">
          <h2>Live Stream de Pacotes</h2>
          <div className="log-controls">
            <input
              placeholder="Search by IP, port, or protocol..."
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
            />
            <div className="protocol-filters">
              {["ALL", "SP", "MODBUS", "TCP"].map((p) => (
                <button
                  key={p}
                  className={protocolFilter === p ? "filter-chip filter-chip-active" : "filter-chip"}
                  onClick={() => setProtocolFilter(p)}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
          <div className="packet-list">
            {filteredPacketLogs.map((p, index) => (
              <div key={`${p.timestamp}-${index}`} className="packet-row">
                <span className="packet-ts">{new Date(p.timestamp).toLocaleTimeString()}</span>
                <span className="packet-proto">{p.protocol}</span>
                <span className="packet-flow">
                  {p.source_ip}:{p.source_port} {"->"} {p.destination_ip}:{p.destination_port}
                </span>
                <span className="packet-dir">{p.direction}</span>
                <span className="packet-bytes">{p.bytes} bytes</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {tab === "clp_cfg" && (
        <section className="panel clp-config-panel">
          <h2>Configuracao por CLP</h2>
          {clpMessage && <p>{clpMessage}</p>}
          <div className="clp-grid">
            {clpConfigs.map((item) => (
              <article key={item.id} className="clp-card">
                <h3>{item.name}</h3>
                <label>
                  IP
                  <input
                    value={item.ip}
                    onChange={(e) =>
                      setClpConfigs((prev) =>
                        prev.map((row) => (row.id === item.id ? { ...row, ip: e.target.value } : row))
                      )
                    }
                  />
                </label>
                <label>
                  Mascara
                  <input
                    value={item.mask}
                    onChange={(e) =>
                      setClpConfigs((prev) =>
                        prev.map((row) => (row.id === item.id ? { ...row, mask: e.target.value } : row))
                      )
                    }
                  />
                </label>
                <label>
                  Gateway
                  <input
                    value={item.gateway}
                    onChange={(e) =>
                      setClpConfigs((prev) =>
                        prev.map((row) => (row.id === item.id ? { ...row, gateway: e.target.value } : row))
                      )
                    }
                  />
                </label>
                <label>
                  Porta Modbus
                  <input
                    value={String(item.modbus_port)}
                    onChange={(e) =>
                      setClpConfigs((prev) =>
                        prev.map((row) =>
                          row.id === item.id ? { ...row, modbus_port: Number(e.target.value || 0) } : row
                        )
                      )
                    }
                  />
                </label>
                <label>
                  Zonas
                  <input
                    value={item.zones}
                    onChange={(e) =>
                      setClpConfigs((prev) =>
                        prev.map((row) => (row.id === item.id ? { ...row, zones: e.target.value } : row))
                      )
                    }
                  />
                </label>
                <button onClick={() => void saveClpConfig(item)}>Salvar {item.name}</button>
              </article>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
