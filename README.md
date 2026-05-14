# Gerenciador de Dispositivos de Automacao (FFT Secure Point -> CLP Proxsys)

Projeto base para:

1. Receber/detectar alertas de zona vindos do Secure Point (FFT).
2. Traduzir o alerta para uma acao operacional no servidor.
3. Enviar comando para o CLP Proxsys via Modbus TCP (porta 502) para acionar/parar sirene.
4. Expor estado operacional para uma integracao visual em TypeScript.

## Topologia

- Secure Point: `192.168.0.1`
- Servidor: `192.168.0.254`
- CLP: `192.168.0.6`
- Modbus TCP: porta `502`

Fluxo logico:

`Secure Point -> Servidor -> CLP`

## Estrutura

- `server/`: backend Python (FastAPI + Modbus + detector de eventos)
- `ui/`: dashboard TypeScript (Vite + React)

## Backend (Python)

### Requisitos

- Python 3.11+

### Instalar

```bash
cd server
python -m venv .venv
. .venv/Scripts/activate
pip install -r requirements.txt
```

### Rodar

```bash
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

### Endpoints principais

- `GET /health`: status do servico
- `GET /state`: estado atual
- `POST /simulate/zone-alert`: simula alerta de zona (para desenvolvimento)
- `POST /simulate/zone-clear`: simula reconhecimento/pausa do alerta
- `WS /ws/events`: stream de eventos para UI

## UI (TypeScript)

### Requisitos

- Node.js 20+

### Instalar e rodar

```bash
cd ui
npm install
npm run dev
```

UI abre por padrao em `http://localhost:5173`.

## Pendente tecnico (captura de trafego FFT)

No backend, o modulo `traffic/packet_decoder.py` ja deixa pontos de extensao para:

1. Ler pacote cru/PCAP.
2. Reconhecer assinatura de alerta por zona.
3. Reconhecer assinatura de "clear/ack" para pausar sirene.

Com uma amostra PCAP, o proximo passo e mapear offsets/campos reais do protocolo do Secure Point.
