(() => {
 const cfg=window.RIFA_CONFIG||{},$=id=>document.getElementById(id);
 let db=null;
 const configured=cfg.SUPABASE_URL&&!cfg.SUPABASE_URL.includes("TU-PROYECTO")&&cfg.SUPABASE_ANON_KEY&&!cfg.SUPABASE_ANON_KEY.includes("TU_CLAVE");
 if(!configured){$("login-message").textContent="Configura primero las credenciales de Supabase en config.js.";return;}
 db=window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_ANON_KEY);
 const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const fmt=n=>String(n).padStart(4,"0");
 $("login-form").addEventListener("submit",async e=>{e.preventDefault();$("login-message").textContent="Validando…";const {error}=await db.auth.signInWithPassword({email:$("email").value,password:$("password").value});if(error){$("login-message").textContent=error.message;return;}await showDashboard();});
 $("logout").addEventListener("click",async()=>{await db.auth.signOut();$("dashboard").hidden=true;$("login-panel").hidden=false;});
 $("reload").addEventListener("click",load);
 async function showDashboard(){const {data:{user}}=await db.auth.getUser();if(!user)return;$("login-panel").hidden=true;$("dashboard").hidden=false;$("admin-user").textContent=user.email;await load();}
 async function load(){
   await db.rpc("refresh_expired_reservations");
   const [{data:numbers,error:ne},{data:orders,error:oe}]=await Promise.all([
    db.from("raffle_numbers").select("number,status").order("number"),
    db.from("raffle_orders").select("id,buyer_name,buyer_phone,total_tickets,total_amount,status,created_at,payment_reference,raffle_ticket_pairs(number_1,number_2)").order("created_at",{ascending:false}).limit(300)
   ]);
   if(ne||oe){alert((ne||oe).message);return;}
   const counts={available:0,reserved:0,sold:0};(numbers||[]).forEach(n=>counts[n.status]=(counts[n.status]||0)+1);
   $("k-available").textContent=counts.available;$("k-reserved").textContent=counts.reserved;$("k-sold").textContent=counts.sold;
   $("k-pending").textContent=(orders||[]).filter(o=>o.status==="pending_payment").length;
   $("number-summary").innerHTML=Object.entries(counts).map(([s,c])=>`<tr><td>${s==="available"?"Disponibles":s==="reserved"?"Reservados":"Vendidos"}</td><td>${c}</td></tr>`).join("");
   $("orders-body").innerHTML=(orders||[]).map(o=>{
     const pairs=(o.raffle_ticket_pairs||[]).map(p=>`${fmt(p.number_1)} + ${fmt(p.number_2)}`).join("<br>");
     const date=new Date(o.created_at).toLocaleString("es-EC");
     const label={pending_payment:"Pendiente",paid:"Pagado",rejected:"Rechazado",expired:"Vencido"}[o.status]||o.status;
     const actions=o.status==="pending_payment"?`<div class="action-group"><button class="action-btn approve" data-id="${o.id}" data-paid="true">Confirmar pago</button><button class="action-btn reject" data-id="${o.id}" data-paid="false">Rechazar</button></div>`:"—";
     return `<tr><td>${date}</td><td>${esc(o.buyer_name)}</td><td>${esc(o.buyer_phone)}${o.payment_reference?`<br><small>Ref: ${esc(o.payment_reference)}</small>`:""}</td><td>${pairs}</td><td>$${Number(o.total_amount).toFixed(2)}</td><td><span class="status-pill ${o.status}">${label}</span></td><td>${actions}</td></tr>`;
   }).join("")||'<tr><td colspan="7">Todavía no hay órdenes.</td></tr>';
   $("orders-body").querySelectorAll("button[data-id]").forEach(b=>b.addEventListener("click",async()=>{
     const paid=b.dataset.paid==="true";if(!confirm(paid?"¿Confirmar que recibiste el pago? Los números pasarán a vendidos.":"¿Rechazar esta orden y liberar sus números?"))return;
     b.disabled=true;const {error}=await db.rpc("admin_set_order_payment",{p_order_id:b.dataset.id,p_paid:paid});
     if(error){alert(error.message);b.disabled=false;return;}await load();
   }));
 }
 db.auth.getSession().then(({data})=>{if(data.session)showDashboard();});
})();
