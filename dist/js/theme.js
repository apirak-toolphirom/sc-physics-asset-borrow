/* ธีมถนอมสายตา: เก็บค่าในเครื่องด้วยคีย์ phyTheme (ใช้ร่วมกันระหว่างหน้าแรกกับระบบ และไม่ถูกล้างตอนออกจากระบบ) */
(()=>{const T=[['','ฟ้าคราม (ค่าเริ่มต้น)','สว่าง/มืดตามการตั้งค่าเครื่อง','#ffffff','#0b5cad'],['sepia','กระดาษถนอมสายตา','โทนครีมอุ่น ลดแสงสีฟ้า อ่านนาน ๆ ไม่ล้าตา','#f3ead6','#8a5a2b'],['sage','เขียวพักสายตา','พื้นเขียวอ่อนหม่น ลดแสงจ้า เหมาะเปิดทั้งวัน','#e4ece0','#3b6a4d'],['night','กลางคืนโทนอุ่น','พื้นมืด ตัวอักษรสีอำพัน แสงน้อย ไม่มีสีฟ้า','#17130f','#e2ab62']],
 H=document.documentElement,K='phyTheme',meta=()=>document.querySelector('meta[name=theme-color]');
 const cur=()=>H.dataset.theme&&T.some(t=>t[0]===H.dataset.theme)?H.dataset.theme:'';
 function apply(id){if(id)H.dataset.theme=id;else delete H.dataset.theme;try{id?localStorage.setItem(K,id):localStorage.removeItem(K)}catch(e){}
  const m=meta();if(m)m.content=getComputedStyle(H).getPropertyValue('--g').trim()||'#0b5cad';
  document.querySelectorAll('.theme-pop [data-theme-id]').forEach(b=>b.setAttribute('aria-checked',b.dataset.themeId===id))}
 function init(){const btn=document.getElementById('themeBtn');if(!btn)return;
  const p=document.createElement('div');p.id='themePop';p.className='theme-pop';p.setAttribute('popover','');p.setAttribute('role','dialog');p.setAttribute('aria-label','เลือกธีม');
  p.innerHTML='<h3>ธีมหน้าจอ</h3><div role="radiogroup" aria-label="ธีม">'+T.map(t=>`<button type="button" role="radio" data-theme-id="${t[0]}"><span class="theme-sw" style="background:${t[3]}"><i style="background:${t[4]}"></i></span><span><b>${t[1]}</b><small>${t[2]}</small></span></button>`).join('')+'</div>';
  document.body.appendChild(p);btn.setAttribute('popovertarget','themePop');
  if(!p.showPopover){p.hidden=true;btn.addEventListener('click',()=>{p.hidden=!p.hidden})} /* เบราว์เซอร์เก่า */
  p.addEventListener('click',e=>{const b=e.target.closest('[data-theme-id]');if(!b)return;apply(b.dataset.themeId);try{p.hidePopover()}catch(_){p.hidden=true}btn.focus()});
  p.addEventListener('toggle',e=>{if(e.newState==='open'){const r=btn.getBoundingClientRect();p.style.top=Math.round(r.bottom+8)+'px'}});
  apply(cur())}
 document.readyState==='loading'?document.addEventListener('DOMContentLoaded',init):init()})();
