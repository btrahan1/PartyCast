const phoneCountSelect = document.getElementById('select-phone-count') as HTMLSelectElement;
const phonesDock = document.getElementById('phones-dock')!;
const autoBotCheckbox = document.getElementById('chk-auto-bot') as HTMLInputElement;
const botBrainSelect = document.getElementById('select-bot-brain') as HTMLSelectElement;
const btnJoinAll = document.getElementById('btn-sim-join-all')!;

let phoneIframes: HTMLIFrameElement[] = [];

// Keep Dev Simulator Bot Brain selector synced live with the server & TV!
const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
let devWs: WebSocket | null = null;
function connectDevWs(): void {
  devWs = new WebSocket(`${proto}//${location.host}/ws`);
  devWs.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'state' && msg.state?.botBrainMode && botBrainSelect) {
        botBrainSelect.value = msg.state.botBrainMode;
      }
    } catch {
      // ignore
    }
  };
  devWs.onclose = () => setTimeout(connectDevWs, 1500);
}
connectDevWs();

botBrainSelect?.addEventListener('change', () => {
  const mode = botBrainSelect.value === 'qwen' ? 'qwen' : 'tactical';
  if (devWs?.readyState === WebSocket.OPEN) {
    devWs.send(JSON.stringify({ type: 'host.set_bot_brain', mode }));
  }
});

function renderPhones(count: number): void {
  phonesDock.innerHTML = '';
  phoneIframes = [];

  for (let i = 1; i <= count; i++) {
    const bezel = document.createElement('div');
    bezel.className = 'phone-bezel';

    const notch = document.createElement('div');
    notch.className = 'phone-notch';
    notch.innerHTML = `<span>📱 Phone #${i}</span><span>Wi-Fi • 100%</span>`;

    const iframe = document.createElement('iframe');
    iframe.className = 'phone-iframe';
    iframe.src = `/play?sim=${i}`;
    phoneIframes.push(iframe);

    bezel.append(notch, iframe);
    phonesDock.appendChild(bezel);
  }
}

phoneCountSelect.addEventListener('change', () => {
  renderPhones(parseInt(phoneCountSelect.value, 10));
});

btnJoinAll.addEventListener('click', () => {
  for (const iframe of phoneIframes) {
    iframe.contentWindow?.postMessage({ type: 'sim.auto_join' }, '*');
  }
});

autoBotCheckbox.addEventListener('change', () => {
  const enabled = autoBotCheckbox.checked;
  for (const iframe of phoneIframes) {
    iframe.contentWindow?.postMessage({ type: 'sim.set_autobot', enabled }, '*');
  }
});

// Boot with 3 simulated phones ready to go (switchable up to 5)
renderPhones(3);
