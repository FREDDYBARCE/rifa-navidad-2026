(() => {
  const cfg = window.RIFA_CONFIG || {};
  const $ = id => document.getElementById(id);
  const state = { client:null, numbers:[], selected:new Set(), refreshTimer:null, busy:false };
  const whatsapp = (text) => `https://wa.me/${cfg.WHATSAPP_NUMBER || "593992095271"}?text=${encodeURIComponent(text)}`;
  const fmt = n => String(n).padStart(4,"0");
  const toast = msg => { const el=$("toast"); el.textContent=msg; el.classList.add("show"); setTimeout(()=>el.classList.remove("show"),3200); };
  const configured = () => cfg.SUPABASE_URL && !cfg.SUPABASE_URL.includes("TU-PROYECTO") && cfg.SUPABASE_ANON_KEY && !cfg.SUPABASE_ANON_KEY.includes("TU_CLAVE");

  function updateSelection(){
    const nums=[...state.selected].sort((a,b)=>a-b);
    $("selected-count").textContent=nums.length;
    $("ticket-count").textContent=nums.length/2;
    $("total-price").textContent=`$${(nums.length/2*2).toFixed(2)}`;
    $("modal-ticket-label").textContent=`${nums.length/2} boletos`;
    $("modal-total").textContent=`$${(nums.length/2*2).toFixed(2)}`;
    const pairs=[];
    for(let i=0;i<nums.length;i+=2) pairs.push(`<div class="pair-row"><span>Boleto ${String(pairs.length+1).padStart(2,"0")}</span><b>${fmt(nums[i])} + ${fmt(nums[i+1])}</b></div>`);
    $("pair-list").innerHTML=pairs.length?pairs.join(""):'<p class="empty-selection">Aún no has seleccionado números.<br>Elige 2 números por cada boleto.</p>';
    $("buy-button").disabled=nums.length===0 || nums.length%2!==0 || state.busy;
    document.querySelectorAll(".number").forEach(b=>b.classList.toggle("selected",state.selected.has(Number(b.dataset.num))));
  }

  function renderNumbers(){
    const q=$("number-search").value.trim();
    const filter=$("number-filter").value;
    const list=state.numbers.filter(n=>(!q||fmt(n.number).includes(q))&&(filter==="all"||n.status===filter));
    if(!list.length){$("number-grid").innerHTML='<div class="no-results">No hay números que coincidan con tu búsqueda.</div>';return;}
    $("number-grid").innerHTML=list.map(n=>{
      const selected=state.selected.has(n.number);
      const disabled=n.status!=="available"&&!selected;
      return `<button class="number ${n.status} ${selected?"selected":""}" data-num="${n.number}" ${disabled?"disabled":""} title="${n.status==="available"?"Disponible":n.status==="sold"?"Vendido":"Reservado"}">${fmt(n.number)}</button>`;
    }).join("");
    $("number-grid").querySelectorAll(".number:not(:disabled)").forEach(b=>b.addEventListener("click",()=>{
      const n=Number(b.dataset.num);
      if(state.selected.has(n)) state.selected.delete(n);
      else {
        if(state.selected.size>=100){toast("Puedes seleccionar hasta 50 boletos por compra.");return;}
        state.selected.add(n);
      }
      updateSelection(); renderNumbers();
    }));
  }

  function updateStats(){
    const a=state.numbers.filter(n=>n.status==="available").length;
    const s=state.numbers.filter(n=>n.status==="sold").length;
    const r=state.numbers.filter(n=>n.status==="reserved").length;
    $("available-count").textContent=a.toLocaleString("es-EC");
    $("sold-count").textContent=s.toLocaleString("es-EC");
    $("reserved-count").textContent=r.toLocaleString("es-EC");
    const pct=Math.round(s/2000*100);
    $("progress-text").textContent=`${pct}% vendido`;
    $("progress-bar").style.width=`${pct}%`;
  }

  async function refresh(){
    if(!state.client)return;
    await state.client.rpc("refresh_expired_reservations");
    const {data,error}=await state.client.from("raffle_numbers").select("number,status,reserved_until").order("number");
    if(error){console.error(error);return;}
    state.numbers=data||[];
    // Si otro visitante tomó un número que estaba en la selección local, se quita.
    for(const n of [...state.selected]){
      const row=state.numbers.find(x=>x.number===n);
      if(!row||row.status!=="available") state.selected.delete(n);
    }
    updateStats();renderNumbers();updateSelection();
  }

  $("number-search").addEventListener("input",renderNumbers);
  $("number-filter").addEventListener("change",renderNumbers);
  $("buy-button").addEventListener("click",()=>{
    if(state.selected.size===0||state.selected.size%2!==0)return;
    $("form-message").textContent="";
    $("purchase-modal").hidden=false;
  });
  $("close-modal").addEventListener("click",()=>$("purchase-modal").hidden=true);
  $("purchase-modal").addEventListener("click",e=>{if(e.target===$("purchase-modal"))$("purchase-modal").hidden=true;});

  $("purchase-form").addEventListener("submit",async e=>{
    e.preventDefault();
    if(state.busy)return;
    if(!state.client){$("form-message").textContent="La conexión aún no está configurada. Contacta al organizador.";return;}
    const nums=[...state.selected].sort((a,b)=>a-b);
    if(nums.length%2){$("form-message").textContent="Cada boleto debe tener exactamente 2 números.";return;}
    const groups=[];for(let i=0;i<nums.length;i+=2)groups.push([nums[i],nums[i+1]]);
    const name=$("buyer-name").value.trim(), phone=$("buyer-phone").value.trim(), reference=$("payment-reference").value.trim();
    state.busy=true;$("reserve-submit").disabled=true;$("reserve-submit").textContent="Reservando números…";$("buy-button").disabled=true;
    const {data,error}=await state.client.rpc("reserve_raffle_numbers",{p_buyer_name:name,p_buyer_phone:phone,p_pairs:groups,p_payment_reference:reference||null});
    state.busy=false;$("reserve-submit").disabled=false;$("reserve-submit").textContent="Reservar y enviar por WhatsApp →";
    if(error){$("form-message").textContent=error.message.includes("unavailable")?"Uno o más números ya no están disponibles. Actualizamos la lista; selecciona otros.":`No se pudo reservar: ${error.message}`;await refresh();return;}
    const orderId=data.order_id;
    const expiry=new Date(data.expires_at).toLocaleTimeString("es-EC",{hour:"2-digit",minute:"2-digit"});
    const msg=`¡Hola Freddy! Quiero confirmar mi participación en la Rifa Navideña 2026.%0A`.replace("%0A","\n")+
      `\nNombre: ${name}\nTeléfono: ${phone}\nOrden: ${orderId}\nBoletos: ${groups.length}\nNúmeros: ${groups.map((p,i)=>`Boleto ${i+1}: ${fmt(p[0])} y ${fmt(p[1])}`).join("; ")}\nTotal: $${(groups.length*2).toFixed(2)}\nReferencia: ${reference||"La enviaré por este medio"}\nVence la reserva: ${expiry}\n\nAdjunto mi comprobante de transferencia.`;
    state.selected.clear();$("purchase-modal").hidden=true;$("purchase-form").reset();await refresh();
    window.open(whatsapp(msg),"_blank","noopener");
    toast("Números reservados por 10 minutos. Envía tu comprobante por WhatsApp.");
  });

  async function start(){
    if(!configured()){
      $("number-grid").innerHTML='<div class="no-results">Para activar la rifa, configura la URL y la clave pública de Supabase en <b>config.js</b> y ejecuta el archivo <b>supabase.sql</b>. La vista previa no utiliza datos ficticios.</div>';
      ["available-count","sold-count","reserved-count"].forEach(id=>$(id).textContent="—");
      return;
    }
    state.client=window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_ANON_KEY);
    await refresh();
    state.client.channel("raffle-live").on("postgres_changes",{event:"*",schema:"public",table:"raffle_numbers"},()=>refresh()).subscribe();
    state.refreshTimer=setInterval(refresh,15000);
  }
  start();
})();
