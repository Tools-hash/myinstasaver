const ENDPOINT = '/api/instagram';
const COOLDOWN_SECONDS = 45;

const urlInput = document.getElementById('urlInput');
const btnGo = document.getElementById('btnGo');
const statusEl = document.getElementById('statusEl');
const resultEl = document.getElementById('resultEl');
const mediaWrap = document.getElementById('mediaWrap');
const usernameEl = document.getElementById('username');
const dateEl = document.getElementById('date');
const likesEl = document.getElementById('likes');
const btnDownload = document.getElementById('btnDownload');
const dlOverlay = document.getElementById('dlOverlay');
const dlText = document.getElementById('dlText');
const dlFill = document.getElementById('dlFill');
const cooldownBox = document.getElementById('cooldownBox');
const cooldownTimer = document.getElementById('cooldownTimer');

let mediaData = null;
let currentIndex = 0;
let mediaList = [];
let cooldownActive = false;
let cooldownInterval = null;

function startCooldown() {
    if (cooldownActive) return;

    cooldownActive = true;
    cooldownBox.classList.add('show');
    btnDownload.disabled = true;
    btnGo.disabled = true;

    let remaining = COOLDOWN_SECONDS;

    function updateTimer() {
        const mins = Math.floor(remaining / 60);
        const secs = remaining % 60;
        cooldownTimer.textContent = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;

        if (remaining <= 0) {
            clearInterval(cooldownInterval);
            cooldownActive = false;
            cooldownBox.classList.remove('show');
            btnDownload.disabled = false;
            btnGo.disabled = false;
            setStatus('✅ Cooldown selesai! Anda dapat mengunduh lagi.', 'success');
        }
        remaining--;
    }

    updateTimer();
    cooldownInterval = setInterval(updateTimer, 1000);
}

function resetCooldown() {
    if (cooldownInterval) {
        clearInterval(cooldownInterval);
        cooldownInterval = null;
    }
    cooldownActive = false;
    cooldownBox.classList.remove('show');
    btnDownload.disabled = false;
    btnGo.disabled = false;
}

function setStatus(msg, type = 'info') {
    statusEl.className = 'status show ' + type;
    const icons = { info: 'fa-circle-info', error: 'fa-circle-xmark', success: 'fa-circle-check', warning: 'fa-triangle-exclamation' };
    statusEl.innerHTML = `<i class="fas ${icons[type]}"></i> ${msg}`;
}

function clearStatus() { statusEl.className = 'status'; }

function formatDate(timestamp) {
    if (!timestamp) return 'Tidak diketahui';
    const date = new Date(timestamp * 1000);
    return date.toLocaleDateString('id-ID');
}

function formatNumber(num) {
    if (!num) return '0';
    if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
    if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
    return num.toString();
}

function renderCarousel() {
    const item = mediaList[currentIndex];
    const isVideo = item.type === 'video';

    if (isVideo) {
        mediaWrap.innerHTML = `
          <video controls playsinline preload="metadata">
            <source src="${item.url}" type="video/mp4">
          </video>
          <div class="carousel-controls">
            ${currentIndex > 0 ? '<button class="carousel-btn" id="prevBtn"><i class="fas fa-chevron-left"></i> Sebelumnya</button>' : '<div></div>'}
            <span class="carousel-index">${currentIndex + 1} / ${mediaList.length}</span>
            ${currentIndex < mediaList.length - 1 ? '<button class="carousel-btn" id="nextBtn">Selanjutnya <i class="fas fa-chevron-right"></i></button>' : '<div></div>'}
          </div>
        `;
    } else {
        mediaWrap.innerHTML = `
          <img src="${item.url}" alt="Instagram post">
          <div class="carousel-controls">
            ${currentIndex > 0 ? '<button class="carousel-btn" id="prevBtn"><i class="fas fa-chevron-left"></i> Sebelumnya</button>' : '<div></div>'}
            <span class="carousel-index">${currentIndex + 1} / ${mediaList.length}</span>
            ${currentIndex < mediaList.length - 1 ? '<button class="carousel-btn" id="nextBtn">Selanjutnya <i class="fas fa-chevron-right"></i></button>' : '<div></div>'}
          </div>
        `;
    }

    const prevBtn = document.getElementById('prevBtn');
    const nextBtn = document.getElementById('nextBtn');
    if (prevBtn) prevBtn.onclick = () => { currentIndex--; renderCarousel(); };
    if (nextBtn) nextBtn.onclick = () => { currentIndex++; renderCarousel(); };
}

function renderResult(data) {
    mediaList = data.media || [];
    currentIndex = 0;

    if (mediaList.length === 0) {
        throw new Error('Tidak ada media ditemukan');
    }

    if (mediaList.length === 1) {
        const item = mediaList[0];
        const isVideo = item.type === 'video';
        if (isVideo) {
            mediaWrap.innerHTML = `<video controls playsinline preload="metadata"><source src="${item.url}" type="video/mp4"></video>`;
        } else {
            mediaWrap.innerHTML = `<img src="${item.url}" alt="Instagram post">`;
        }
    } else {
        renderCarousel();
    }

    usernameEl.textContent = data.username || 'Pengguna Instagram';
    dateEl.textContent = formatDate(data.taken_at);
    likesEl.textContent = formatNumber(data.likes);

    mediaData = {
        username: data.username,
        mediaList: mediaList,
        isMultiple: mediaList.length > 1
    };

    resultEl.classList.add('show');
    btnDownload.disabled = false;
    resultEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    setStatus('✅ Media siap diunduh!', 'success');
}

async function downloadMedia(url, filename) {
    dlOverlay.classList.add('show');
    dlFill.style.width = '0%';
    dlText.textContent = 'Menghubungkan ke server...';

    try {
        const proxyUrl = `/api/instagram?url=${encodeURIComponent(url)}`;
        const response = await fetch(proxyUrl);

        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        const contentLength = response.headers.get('content-length');
        const total = contentLength ? parseInt(contentLength) : 0;
        const reader = response.body.getReader();
        const chunks = [];
        let receivedLength = 0;

        dlText.textContent = 'Mengunduh media...';

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            chunks.push(value);
            receivedLength += value.length;

            if (total > 0) {
                const percent = Math.round((receivedLength / total) * 100);
                dlFill.style.width = percent + '%';
                const mbReceived = (receivedLength / 1024 / 1024).toFixed(1);
                const mbTotal = (total / 1024 / 1024).toFixed(1);
                dlText.textContent = `${mbReceived} MB / ${mbTotal} MB (${percent}%)`;
            } else {
                const mbReceived = (receivedLength / 1024 / 1024).toFixed(1);
                const estimatedPercent = Math.min(95, (receivedLength / (1024 * 1024 * 25)) * 100);
                dlFill.style.width = estimatedPercent + '%';
                dlText.textContent = `Mengunduh… ${mbReceived} MB`;
            }
        }

        dlFill.style.width = '100%';
        dlText.textContent = 'Menyimpan file...';

        const blob = new Blob(chunks, { type: url.match(/\.mp4/) ? 'video/mp4' : 'image/jpeg' });
        const downloadUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = downloadUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);

        setTimeout(() => URL.revokeObjectURL(downloadUrl), 10000);
        dlOverlay.classList.remove('show');

        startCooldown();
        setStatus(`✅ Download selesai! Cooldown ${COOLDOWN_SECONDS} detik berlaku.`, 'success');

    } catch (error) {
        console.error('Download error:', error);
        dlOverlay.classList.remove('show');
        setStatus('⚠️ Gagal download. Coba buka link di tab baru.', 'warning');
        setTimeout(() => window.open(url, '_blank'), 1000);
    }
}

async function fetchInstagram(url) {
    const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url })
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (json.error) throw new Error(json.error);
    return json;
}

btnGo.addEventListener('click', async () => {
    const rawUrl = urlInput.value.trim();
    if (!rawUrl) { setStatus('Masukkan link Instagram terlebih dahulu.', 'error'); return; }
    if (!rawUrl.includes('instagram.com')) { setStatus('Link harus dari domain instagram.com', 'error'); return; }

    resultEl.classList.remove('show');
    mediaData = null;
    clearStatus();

    btnGo.disabled = true;
    btnGo.innerHTML = '<span class="spin"></span> Memproses…';
    setStatus('Mengambil data Instagram...', 'info');

    try {
        const data = await fetchInstagram(rawUrl);
        renderResult(data);
        clearStatus();
    } catch (err) {
        setStatus(`Error: ${err.message}. Pastikan link valid dan postingan publik.`, 'error');
    } finally {
        btnGo.disabled = false;
        btnGo.innerHTML = '<i class="fas fa-arrow-right"></i> <span>Proses</span>';
    }
});

urlInput.addEventListener('keydown', e => { if (e.key === 'Enter') btnGo.click(); });

btnDownload.addEventListener('click', async () => {
    if (!mediaData || !mediaData.mediaList) return;
    if (cooldownActive) {
        setStatus(`⚠️ Cooldown aktif. Tunggu ${COOLDOWN_SECONDS} detik sebelum download lagi.`, 'warning');
        return;
    }

    const media = mediaData.isMultiple ? mediaList[currentIndex] : mediaList[0];
    const ext = media.type === 'video' ? 'mp4' : 'jpg';
    const filename = `instagram_${mediaData.username || 'post'}_${Date.now()}.${ext}`;

    btnDownload.disabled = true;
    btnDownload.querySelector('span').textContent = 'Memulai download...';
    await downloadMedia(media.url, filename);
    btnDownload.disabled = false;
    btnDownload.querySelector('span').textContent = 'Download Media';
});