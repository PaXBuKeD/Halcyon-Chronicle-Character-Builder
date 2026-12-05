import { CONFIG } from './config.js';
import { loadAll, clearCache } from './data.js';
import { start } from './ui.js';

const bar = document.querySelector('#loadbar');
const msg = document.querySelector('#loadmsg');

async function boot() {
  try {
    const campaign = await (await fetch('data/campaign.json')).json();
    const db = await loadAll(campaign, (done, total, url, cached) => {
      bar.style.width = `${Math.min(100, Math.round((done / total) * 100))}%`;
      msg.textContent = `กำลังโหลดข้อมูล ${done} ไฟล์${cached ? ' (จากเครื่อง)' : ''}`;
    });
    window.__db = db; // for debugging in the browser console
    document.querySelector('#loading').hidden = true;
    document.querySelector('#app').hidden = false;
    start(db);
  } catch (e) {
    console.error(e);
    msg.innerHTML = `โหลดข้อมูลไม่สำเร็จ: ${e.message}<br>ลองรีเฟรชหน้า ถ้ายังไม่ได้ แจ้ง DM (ที่ดึงข้อมูลอาจย้ายไปแล้ว แก้ได้ในไฟล์ js/config.js)`;
  }
}
document.querySelector('#refresh').addEventListener('click', async () => {
  if (!confirm('ล้างข้อมูลที่เก็บในเครื่องแล้วโหลดใหม่จาก 5eTools? (ตัวละครที่ทำค้างไม่หาย)')) return;
  await clearCache(); location.reload();
});
boot();
