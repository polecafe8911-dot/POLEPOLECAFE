import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {getAuth,createUserWithEmailAndPassword,signInWithEmailAndPassword,onAuthStateChanged,setPersistence,browserLocalPersistence} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {getFirestore,doc,getDoc,setDoc,updateDoc,arrayUnion,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
const firebaseConfig={apiKey:'AIzaSyC3xILzwEFVRfPhUGA8nbovtQrBPABZ90o',authDomain:'polepolecafe.firebaseapp.com',projectId:'polepolecafe',storageBucket:'polepolecafe.firebasestorage.app',messagingSenderId:'904738626681',appId:'1:904738626681:web:3353825a57c7bd194e88a8'};
const fb=initializeApp(firebaseConfig),auth=getAuth(fb),db=getFirestore(fb);
let editingSaleIndex=null;
let user=null,master={},state={checklists:[],notes:[],prep:[],history:[],stockAdjust:[],sales:[],prices:{},checkTaskExtras:[],everydayTaskExtras:[],dailyCheckTasks:{},dailyReminderTimes:{},dailyTaskDone:{},dailyTaskPriorities:{},checkDrafts:{},outingItems:[],outingCases:[{name:'カトラリー',items:[{name:'割り箸',qty:'',unit:'膳',checked:false},{name:'スプーン',qty:'',unit:'本',checked:false},{name:'フォーク',qty:'',unit:'本',checked:false}]},{name:'食器・容器',items:[{name:'紙皿',qty:'',unit:'枚',checked:false},{name:'紙コップ',qty:'',checked:false}]},{name:'衛生用品',items:[{name:'おしぼり',qty:'',checked:false},{name:'ゴミ袋',qty:'',unit:'枚',checked:false}]}],evaPamphlets:{},ntfyTopic:''},tab='check';
const notesSeenKey=()=>`pole_notes_seen_${user?.uid||user?.email||'guest'}`;
function updateNotesBadge(){const b=document.querySelector('#tabs button[data-tab="notes"]');if(!b)return;const seen=Number(localStorage.getItem(notesSeenKey())||0),unread=Math.max(0,(state.notes||[]).length-seen);b.innerHTML=`共有ノート${unread?` <span class="notice-badge">●</span>`:''}`;b.setAttribute('aria-label',unread?`共有ノートに未確認のお知らせが${unread}件あります`:'共有ノート');}
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const yen=n=>Number(n||0).toLocaleString('ja-JP',{maximumFractionDigits:0});
const today=()=>new Date().toLocaleDateString('sv-SE');
async function rolloverDailyTasks(){state.dailyCheckTasks=state.dailyCheckTasks||{};state.dailyTaskDone=state.dailyTaskDone||{};const current=today(),carry=[];for(const [date,items] of Object.entries(state.dailyCheckTasks)){if(date>=current)continue;const latest=(state.checklists||[]).filter(c=>c.date===date).slice(-1)[0];const done=new Set([...(state.dailyTaskDone[date]||[]),...(latest?.done||[])]);for(const item of (items||[]))if(!done.has(item))carry.push(item);state.dailyCheckTasks[date]=[]}if(carry.length)state.dailyCheckTasks[current]=[...new Set([...(state.dailyCheckTasks[current]||[]),...carry])];}
const tasks=['電気類','空調','鍵','BGM','ゴミ','洗い物','発注','SNS','在庫管理入力','レジ','店休日POP'];
const everydayTasks=()=>[...tasks,...(state.everydayTaskExtras||[])];
const nav=$('#tabs');
nav.insertAdjacentHTML('beforeend','<button data-tab="sales">売上管理</button><button data-tab="recipes">商品・レシピ</button><button data-tab="outing">出店用チェックリスト</button>');
async function load(){
  const d=await fetch('./data%20.json');if(!d.ok)throw new Error('data .jsonを読み込めません');
  master=await d.json();
  try{
    const s=await getDoc(doc(db,'shared','appData'));
    if(s.exists()){
      state={...state,...s.data()};
      if(!Array.isArray(s.data().outingCases)){
        const legacy=s.data().outingItems||[];
        if(legacy.length){
          const groups={'カトラリー':[],'食器・容器':[],'衛生用品':[],'その他':[]};
          for(const item of legacy){const n=item.name||'';const group=['割り箸','スプーン','フォーク','ナイフ'].includes(n)?'カトラリー':['紙皿','紙コップ'].includes(n)?'食器・容器':['おしぼり','ゴミ袋'].includes(n)?'衛生用品':'その他';groups[group].push(item);}
          state.outingCases=Object.entries(groups).filter(([,items])=>items.length).map(([name,items])=>({name,items}));
        }
      }
      state.outingCases=Array.isArray(state.outingCases)?state.outingCases:[];
      state.dailyCheckTasks=state.dailyCheckTasks||{};
      state.dailyTaskPriorities=state.dailyTaskPriorities||{};
      state.everydayTaskExtras=state.everydayTaskExtras||[];
      // 毎日の固定項目とは別に、日ごとの追加作業を管理する。
      // 誤って登録されたソーセージ・ベーコンは、過去の日付を含めて共有データから除去する。
      let cleaned=false;
      state.dailyCheckTasks=state.dailyCheckTasks||{};
      for(const [date,items] of Object.entries(state.dailyCheckTasks)){
        const next=(items||[]).filter(t=>!['ソーセージ','ベーコン'].includes(typeof t==='string'?t:t?.name));
        if(next.length!==(items||[]).length){state.dailyCheckTasks[date]=next;cleaned=true;}
      }
      if((state.checkTaskExtras||[]).some(t=>['ソーセージ','ベーコン'].includes(t)))cleaned=true;
      state.checkTaskExtras=(state.checkTaskExtras||[]).filter(t=>!['ソーセージ','ベーコン'].includes(t));
      if(cleaned)await save();
      if(state.stockData)for(const [k,v] of Object.entries(state.stockData))if(master.stock[k])master.stock[k]=v;
      if(state.recipesData)master.recipes=state.recipesData;
      if(state.productsData)master.products=state.productsData;
      if(state.pricesData)state.prices=state.pricesData;
      // 既存の売上記録も、商品とテイクアウト区分から正しい税率・内税額へ再計算する。
      let salesTaxMigrated=false;
      state.sales=Array.isArray(state.sales)?state.sales:[];
      for(const sale of state.sales){
        const rate=salesTaxRate(sale.product,!!sale.takeout);
        const taxAmount=Math.round(Number(sale.amount||0)*rate/(100+rate));
        if(Number(sale.taxRate)!==rate||Number(sale.taxAmount)!==taxAmount){
          sale.taxRate=rate;sale.taxAmount=taxAmount;salesTaxMigrated=true;
        }
      }
      if(salesTaxMigrated)await save();
      if(state.manualData)master.manual=state.manualData;
      // 英語接客マニュアルは初回のみ追加し、以後はスタッフが編集・追加・削除した内容を保持する。
      if(!master.manual)master.manual={};
      if(!Array.isArray(master.manual['英語接客マニュアル'])){
        master.manual['英語接客マニュアル']=[
          {item:'GREETING・ご挨拶',content:'Hello! — こんにちは\nWelcome! — いらっしゃいませ\nThank you! — ありがとうございます'},
          {item:'ORDER・ご注文',content:'How many people? — 何名様ですか？\nFor here or to go? — 店内ですか？お持ち帰りですか？\nWhat would you like? — ご注文は何になさいますか？\nAnything else? — 他にご注文はありますか？\nWould you like a drink? — お飲み物はいかがですか？'},
          {item:'PAYMENT・お会計',content:'Please pay first. — 先にお支払いください。\nCash or electronic payment. — 現金または電子決済\nThank you for your payment. — お支払いありがとうございます。'},
          {item:'CUSTOMER SERVICE・接客',content:'This way, please. — こちらへどうぞ\nPlease wait a moment. — 少々お待ちください\nHere you are. — どうぞ\nEnjoy your meal! — お食事をお楽しみください\nThank you! — ありがとうございます'},
          {item:'IN-STORE GUIDE・店内案内',content:'Water is self-service. — お水はセルフサービスです。\nPlease order at the counter. — カウンターでご注文ください。\nThe restroom is over there. — お手洗いはあちらです。\nTakeout is available. — テイクアウトできます。'},
          {item:'ONE ORDER・ご注文について',content:'One order per person. — 1人1オーダー制です。\nDrink sets are available with all menu items. — 全商品ドリンクセット対応です。\nPlease choose from the yellow section. — 黄色い枠からお選びください。'},
          {item:'WHEN YOU DON’T UNDERSTAND・聞き取れないとき',content:'Could you say that again? — もう一度お願いします。\nCould you speak more slowly, please? — もう少しゆっくり話していただけますか？\nI’m sorry, I don’t understand. — 申し訳ありません、分かりません。\nJust a moment, please. — 少々お待ちください。'}
        ];
      }
      // 既存利用者にもエヴァンゲリオンファン向け案内を一度だけ追加する。
      if(!state.evangelionTownGuideAdded){
        const section=master.manual['英語接客マニュアル'];
        if(Array.isArray(section)&&!section.some(x=>x.item==='EVANGELION・近くの見どころ')){
          section.push({item:'EVANGELION・近くの見どころ',content:'A LITTLE TIP FOR EVANGELION FANS!\nThere is an Evangelion-themed shutter in the nearby shopping street called Gintengai!\nDid you know that UNIQLO’s roots began here in Ube?\nWe hope you enjoy exploring the town! ✨'});
        }
        state.evangelionTownGuideAdded=true;
      }
    }else await save();
    await rolloverDailyTasks();
    await save();
  }catch(e){$('#loginMsg').textContent='共有データに接続できません: '+e.message}
}
async function save(){
  if(!user)return;
  // 優先順位は専用の部分更新で保存し、他画面の古いstateで上書きしない。
  const {dailyTaskPriorities,pushTokens,pushVapidKey,...sharedState}=state;
  await setDoc(doc(db,'shared','appData'),{...sharedState,stockData:master.stock,recipesData:master.recipes,productsData:master.products,pricesData:state.prices,manualData:master.manual,updatedAt:serverTimestamp()},{merge:true});
}
function show(){$('#tabs').hidden=!user;$('#login').hidden=!!user;$('#authState').textContent=user?(user.email||'ログイン中'):'未ログイン';if(user)render()}
setPersistence(auth,browserLocalPersistence).then(()=>onAuthStateChanged(auth,async u=>{user=u;if(u){try{await load();show()}catch(e){$('#loginMsg').textContent=e.message;show()}}else show()})).catch(e=>{$('#loginMsg').textContent='ログイン状態を保存できません: '+e.message;});
$('#loginBtn').onclick=async()=>{try{await signInWithEmailAndPassword(auth,$('#email').value,$('#password').value);$('#loginMsg').textContent=''}catch(e){$('#loginMsg').textContent=e.message}};
$('#signupBtn').onclick=async()=>{try{await createUserWithEmailAndPassword(auth,$('#email').value,$('#password').value);$('#loginMsg').textContent='登録しました'}catch(e){$('#loginMsg').textContent=e.message}};
$('#tabs').onclick=e=>{let b=e.target.closest('button[data-tab]');if(!b)return;tab=b.dataset.tab;render()};
function render(){
  if(tab==='notes')localStorage.setItem(notesSeenKey(),String((state.notes||[]).length));
  updateNotesBadge();
  document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
  let a=$('#app');
  if(tab==='check')a.innerHTML=checkUI();
  if(tab==='stock')a.innerHTML=stockUI();
  if(tab==='prep')a.innerHTML=prepUI();
  if(tab==='manual')a.innerHTML=manualUI();
  if(tab==='notes')a.innerHTML=notesUI();
  if(tab==='records')a.innerHTML=recordsUI();
  if(tab==='sales')a.innerHTML=salesUI();
  if(tab==='recipes')a.innerHTML=recipesUI();
  if(tab==='outing')a.innerHTML=outingUI();
  wire();
}
function salesChecklistAmount(s){const rate=salesTaxRate(s.product,!!s.takeout);const amount=Number(s.amount||0);return rate===8?Math.round(amount*108/110):amount;}
function checkSalesHTML(date){const daily=(state.sales||[]).filter(s=>s.date===date);const grouped={};let total=0;daily.forEach(s=>{const rate=salesTaxRate(s.product,!!s.takeout);const amount=salesChecklistAmount(s);total+=amount;const key=s.product+'\\u0000'+rate;if(!grouped[key])grouped[key]={name:s.product,rate,qty:0,amount:0};grouped[key].qty+=Number(s.qty||0);grouped[key].amount+=amount});return `<div class="item"><b>売上合計：¥${yen(total)}</b>${Object.values(grouped).map(v=>`<div>${esc(v.name)} ×${v.qty}　¥${yen(v.amount)}（${v.rate}%）</div>`).join('')||'<div class="muted">売上登録なし</div>'}</div>`}
function dailyTaskRows(date){const order={'必須（今日中）':0,'できれば今日':1,'後回しOK':2};const priorities=state.dailyTaskPriorities?.[date]||{};return (state.dailyCheckTasks?.[date]||[]).map((t,index)=>({t,index,priority:priorities[t]||'できれば今日'})).sort((a,b)=>(order[a.priority]??1)-(order[b.priority]??1)||a.index-b.index).map(({t,priority})=>`<div class="check-row"><label class="check"><input type="checkbox" class="task daily-task" data-date="${esc(date)}" value="${esc(t)}" ${(state.dailyTaskDone?.[date]||[]).includes(t)?'checked':''}>${esc(t)}</label><select class="taskPriority" data-task="${esc(t)}" aria-label="${esc(t)}の優先順位"><option value="必須（今日中）" ${priority==='必須（今日中）'?'selected':''}>必須（今日中）</option><option value="できれば今日" ${priority==='できれば今日'?'selected':''}>できれば今日</option><option value="後回しOK" ${priority==='後回しOK'?'selected':''}>後回しOK</option></select><button type="button" class="danger" data-delete-daily-task="${esc(t)}">削除</button></div>`).join('')}
function checklistShareLines(date,doneValues,labels){
 const everyday=everydayTasks(),everydaySet=new Set(everyday),allLabels=labels||[...everyday,...(state.dailyCheckTasks?.[date]||[])],done=new Set(doneValues||[]);
 const everydayPending=everyday.filter(t=>!done.has(t));
 const daily=(allLabels||[]).filter(t=>!everydaySet.has(t));
 const lines=['【毎日やること】',everydayPending.length?'未完了あり\n'+everydayPending.map(t=>'・'+t).join('\n'):'チェックOK','【今日やること】'];
 if(!daily.length)lines.push('項目なし');
 else lines.push(...daily.map(t=>(done.has(t)?'☑ ':'☐ ')+t));
 return lines;
}
function dailyReminderHTML(date){const value=state.dailyReminderTimes?.[date]||'';const topic=state.ntfyTopic||'';return `<div class="item"><b>未完了のお知らせ時刻</b><div class="row"><input id="dailyReminderTime" type="time" value="${esc(value)}"><button id="saveReminderTime" class="sub">時刻を保存</button></div><div class="muted">設定した時刻に、登録済みのスタッフ端末へ通知します。</div><details class="item"><summary><b>通知の初期設定</b></summary><p class="muted">①各スタッフのiPhoneに無料のntfyアプリを入れます。②下の通知先をアプリで登録し、通知を許可してください。全員が同じ通知先を登録すると、全員に届きます。</p><p><b>通知先：</b><code>${esc(topic||'時刻保存後に自動作成')}</code></p><div class="actions"><button id="copyNtfyTopic" class="sub" ${topic?'':'disabled'}>通知先をコピー</button><button id="openNtfyApp">ntfyアプリを開く</button></div><p class="muted">通知先の名前はスタッフ以外に公開しないでください。通知はntfyのサービスを経由します。</p></details></div>`;}
function checkUI(){const date=today(),draft=state.checkDrafts?.[date]||{};return `<div class="card"><h2>業務チェック</h2><div id="dailyReminder">${dailyReminderHTML(date)}</div><div class="row"><input id="staff" placeholder="スタッフ名" value="${esc(draft.staff||"")}"><input id="workdate" type="date" value="${date}"></div><h3>毎日やること</h3><div id="everydayTasks">${everydayTasks().map(t=>`<div class="check-row"><label class="check"><input type="checkbox" class="task" value="${esc(t)}">${esc(t)}</label>${(state.everydayTaskExtras||[]).includes(t)?`<button type="button" class="danger" data-delete-everyday="${esc(t)}">削除</button>`:''}</div>`).join('')}</div><div class="row"><input id="newEverydayTask" placeholder="毎日やることに追加する項目"><button id="addEverydayTask" class="sub">追加</button></div><h3>今日やること</h3><div id="todayTasks">${dailyTaskRows(date)}</div><div class="row"><input id="newCheckTask" placeholder="今日追加する作業（仕込み・マネージャーからの指示など）"><button id="addCheckTask" class="sub">項目を追加</button></div><h3>売上確認</h3><div id="checkSalesSummary">${checkSalesHTML(date)}</div><h3>両替報告</h3><label><input type="radio" name="change" value="有り" ${draft.change==="有り"?"checked":""}> 🔴 両替あり</label> <label><input type="radio" name="change" value="無し" ${draft.change==="無し"?"checked":""}> ⚪ 両替なし</label><div id="exchangeAmountWrap" hidden class="item"><label for="exchangeAmount">両替金額（円）</label><input id="exchangeAmount" type="number" min="0" step="1" placeholder="例：10000" value="${esc(draft.changeAmount??"")}"></div><h3>概況</h3><textarea id="overview">${esc(draft.overview||"")}</textarea><h3>共有・発注</h3><textarea id="orderShare">${esc(draft.orderShare||"")}</textarea><div class="actions"><button id="saveCheck">チェックを保存</button><button class="sub" id="shareCheck">LINE共有</button></div></div>`}
function stockUI(){return `<div class="card"><h2>在庫管理</h2><p class="muted">入庫・廃棄・販売を記録します。</p><input id="stockSearch" placeholder="在庫を検索"><div id="stockList">${Object.entries(master.stock||{}).map(([n,v])=>`<div class="item stockrow"><b>${esc(n)}</b><span class="pill">現在庫 ${v.current}</span><div class="row"><input type="number" min="0" step="0.1" placeholder="数量" id="qty-${encodeURIComponent(n)}"><button data-stock="in" data-name="${esc(n)}">入庫＋</button><button class="danger" data-stock="out" data-name="${esc(n)}">廃棄−</button></div></div>`).join('')}</div><p class="muted">販売の登録は「売上管理」から行います。</p></div>`}
function prepUI(){return `<div class="card"><h2>仕込み管理</h2><input id="prepName" placeholder="仕込み品目"><div class="row"><input id="prepQty" placeholder="数量"><input id="prepStaff" placeholder="担当者"></div><textarea id="prepNote" placeholder="メモ"></textarea><button id="addPrep">仕込みを登録</button></div><div class="card"><h3>仕込み項目（マニュアルより）</h3>${(master.prep||[]).map(x=>`<div class="item"><b>${esc(x.item)}</b><div>${esc(x.content)}</div><div class="muted">${esc(x.caution)}</div></div>`).join('')}${state.prep.map((p,i)=>`<div class="item"><b>${esc(p.name)}</b> ${esc(p.qty)} <span class="pill">${esc(p.status)}</span><div class="muted">${esc(p.staff)} · ${esc(p.date)}</div><button data-prepdone="${i}">完了</button></div>`).join('')}</div>`}
function manualUI(){
 const sections=master.manual||{};
 return `<div class="card"><h2>マニュアル</h2><input id="manualSearch" placeholder="項目・手順を検索"><div id="manualSections">${Object.entries(sections).map(([section,items],si)=>`<details class="manual-section"><summary><b>${esc(section)}</b></summary><div class="manual-items">${(items||[]).map((x,i)=>`<details class="manual-entry"><summary><b>${esc(x.item)}</b></summary><div class="item"><div>${esc(x.content)}</div>${x.caution?`<div class="muted">注意：${esc(x.caution)}</div>`:'' }<div class="actions"><button data-manual-edit="${si}:${i}" class="sub">編集</button><button data-manual-delete="${si}:${i}" class="danger">削除</button></div></div></details>`).join('')}</div></details>`).join('')}</div><hr><h3>項目を追加</h3><input id="manualNewSection" placeholder="見出し（例：開店準備）"><input id="manualNewItem" placeholder="項目名"><textarea id="manualNewContent" placeholder="手順・内容"></textarea><textarea id="manualNewCaution" placeholder="注意事項（任意）"></textarea><button id="manualAdd">追加して保存</button><p id="manualMsg" class="muted"></p></div>`;
}
function notesUI(){return `<div class="card"><h2>共有ノート</h2><input id="noteTitle" placeholder="タイトル"><textarea id="noteBody" placeholder="共有内容"></textarea><button id="addNote">共有ノートを投稿</button></div><div class="card">${state.notes.slice().reverse().map((n,i)=>`<div class="item"><b>${esc(n.title)}</b><div>${esc(n.body)}</div><div class="muted">${esc(n.author)} · ${esc(n.date)}</div><button class="danger" data-delnote="${state.notes.length-1-i}">削除</button></div>`).join('')}</div>`}
function recordsUI(){
 const checks=(state.checklists||[]).slice().map((c,i)=>({...c,_index:i})).reverse();
 const stocks=(state.stockAdjust||[]).slice().reverse();
 const sales=(state.sales||[]).map((s,i)=>({...s,_index:i})).reverse();
 const preps=(state.prep||[]).slice().reverse();
 const section=(key,title,items,html)=>`<details class="record-section" data-record-section="${key}"><summary><b>${title}</b><span class="record-count">${items.length}件</span></summary><div class="record-section-body">${items.length?items.map(html).join(''):'<p class="muted">記録はありません。</p>'}</div></details>`;
 return `<div class="card"><h2>記録</h2><p class="muted">キーワードで全記録を検索できます。日付・商品名・担当者・内容などで探してください。</p><input id="recordsSearch" type="search" placeholder="記録を検索（例：日付、商品名、スタッフ名）"><div class="row"><select id="recordsCategory"><option value="all">すべての記録</option><option value="check">業務チェック</option><option value="stock">在庫履歴</option><option value="sales">売上履歴</option><option value="prep">仕込み履歴</option></select><button type="button" class="sub" id="clearRecordsSearch">検索をクリア</button></div><p id="recordsResultCount" class="muted">全記録を表示しています</p>
 ${section('check','業務チェック',checks,c=>`<div class="item record-entry" data-record-entry data-record-type="check"><b>${esc(c.date)} · ${esc(c.staff||'担当者未入力')}</b><div class="muted">完了 ${(c.done||[]).length}/${(c.taskLabels||tasks).length}</div><div class="record-unfinished"><b>未完了：</b>${(c.taskLabels||tasks).filter(t=>!(c.done||[]).includes(t)).map(t=>esc(t)).join('、')||'なし'}</div><div class="muted">${Object.entries(c.priority||{}).filter(([k,v])=>v!=='通常').map(([k,v])=>`${esc(k)}：${esc(v)}`).join(' ／ ')}</div><div>${esc(c.overview||'')}</div><div class="muted">${esc(c.orderShare||'')}</div><div class="actions"><button data-edit-check="${c._index}" class="sub">編集</button><button data-share-saved-check="${c._index}">この記録をLINE共有</button></div></div>`)}
 ${section('stock','在庫の履歴',stocks,x=>`<div class="item record-entry" data-record-entry data-record-type="stock"><b>${esc(x.date)} · ${esc(x.name)}</b><div>${x.delta>0?'+':''}${esc(x.delta)} （${esc(x.type)}）</div><button class="sub" data-edit-stock="${(state.stockAdjust||[]).length-1-(state.stockAdjust||[]).slice().reverse().indexOf(x)}">編集</button></div>`)}
 ${section('sales','売上履歴',sales,s=>`<div class="item record-entry" data-record-entry data-record-type="sales"><b>${esc(s.date)} · ${esc(s.product)}</b><div>数量 ${esc(s.qty)} × ¥${yen(s.price)} = <b>¥${yen(s.amount)}</b></div><div class="muted">${s.taxRate?((s.takeout?'テイクアウト':'店内')+'・消費税'+s.taxRate+'%（税込）'):''} ${esc(s.staff||'')}</div><button class="sub" data-edit-record-sale="${s._index}">編集</button></div>`)}
 ${section('prep','仕込み履歴',preps,p=>`<div class="item record-entry" data-record-entry data-record-type="prep"><b>${esc(p.date)} · ${esc(p.name)}</b><div>${esc(p.qty)} · ${esc(p.status)}</div><div class="muted">${esc(p.staff||'')} ${esc(p.note||'')}</div><button class="sub" data-edit-prep="${(state.prep||[]).length-1-(state.prep||[]).slice().reverse().indexOf(p)}">編集</button></div>`)}
 </div>`;
}
function salesTaxRate(productName,takeout){const product=(master.products||[]).find(p=>p.name===productName);const isEva=product?.category==='エヴァンゲリオン'||['初号機ブラックドーナツ','赤き覚醒Ｌ.C.Ｌ.レッドジンジャー'].includes(productName);return takeout&&!isEva?8:10}
function updateSalesTaxLabel(){const p=$('#salesProduct')?.value||'',takeout=!!$('#salesTakeout')?.checked,label=$('#salesTaxLabel');if(label)label.textContent=p?('適用税率：'+salesTaxRate(p,takeout)+'%（税込価格）'):'商品を選択してください'}
function evaSummary(date){const daily=(state.sales||[]).filter(s=>s.date===date);const donuts=daily.filter(s=>String(s.product||'').includes('ドーナツ')).reduce((n,s)=>n+Number(s.qty||0),0);const drinks=daily.filter(s=>String(s.product||'').includes('レッドジンジャー')||(String(s.product||'').includes('エヴァ')&&String(s.product||'').includes('ドリンク')&&!String(s.product||'').includes('セット'))).reduce((n,s)=>n+Number(s.qty||0),0);return {donuts,drinks,stickers:donuts+drinks,pamphlets:Number(state.evaPamphlets?.[date]||0)};}
function evaSummaryHTML(date){const e=evaSummary(date);return `<div>ドーナツ：${e.donuts}個</div><div>ドリンク：${e.drinks}杯</div><div>ステッカー：${e.stickers}枚</div><div>パンフレット：${e.pamphlets}部</div>`;}
function salesShareLines(date){const daily=(state.sales||[]).filter(s=>s.date===date);const total=daily.reduce((n,s)=>n+Number(s.amount||0),0);const byTax={10:0,8:0};const grouped={};daily.forEach(s=>{const rate=Number(s.taxRate)||salesTaxRate(s.product,!!s.takeout);byTax[rate]=(byTax[rate]||0)+Number(s.amount||0);if(!grouped[s.product])grouped[s.product]={qty:0,amount:0};grouped[s.product].qty+=Number(s.qty||0);grouped[s.product].amount+=Number(s.amount||0)});const salesText=Object.entries(grouped).map(([name,v])=>`${name} ×${v.qty}　¥${yen(v.amount)}`).join('\n')||'売上登録なし';const e=evaSummary(date);return ['【売上報告】','売上合計：¥'+yen(total),'10％対象（税込）：¥'+yen(byTax[10]||0),'8％対象（税込）：¥'+yen(byTax[8]||0),'【商品別売上】',salesText,'【エヴァ集計】','ドーナツ：'+e.donuts+'個','ドリンク：'+e.drinks+'杯','ステッカー：'+e.stickers+'枚','パンフレット：'+e.pamphlets+'部'];}
function salesUI(){
 const products=master.products||[];
 const daily=(state.sales||[]).filter(s=>s.date===today());
 const total=daily.reduce((n,s)=>n+Number(s.amount||0),0);
 return `<div class="card"><h2>売上管理</h2><div class="pill">本日の売上合計 ¥${yen(total)}</div><div class="row"><input id="salesDate" type="date" value="${today()}"><select id="salesProduct"><option value="">商品を選択</option>${products.map(p=>`<option value="${esc(p.name)}">${esc(p.name)}</option>`).join('')}</select></div><label class="check"><input id="salesTakeout" type="checkbox"> テイクアウト</label><p id="salesTaxLabel" class="muted">商品を選択してください</p><div class="row"><input id="salesQty" type="number" min="1" step="1" value="1" placeholder="数量"><input id="salesPrice" type="number" min="0" step="1" placeholder="販売価格（税込・円）"></div><button id="recordSale">売上を登録・在庫を減らす</button><p class="muted">販売価格は税込で入力してください。店内は10%、テイクアウトは8%。ただしエヴァのドーナツ・ドリンクはテイクアウトでも10%です。商品ごとの価格は下で登録できます。</p></div><div class="card"><h3>エヴァ集計</h3><div id="evaSummary">${evaSummaryHTML(today())}</div><div class="row"><label for="evaPamphlets">パンフレット配布数</label><input id="evaPamphlets" type="number" min="0" step="1" value="${state.evaPamphlets?.[today()]??0}"></div><p class="muted">ドーナツ・ドリンクは売上登録数から自動集計、ステッカーは合計数です。</p></div><div class="card"><h3>商品別価格設定（税込）</h3>${products.map(p=>`<div class="row price-row"><label>${esc(p.name)}</label><input type="number" min="0" step="1" data-price="${esc(p.name)}" value="${state.prices?.[p.name]??''}" placeholder="円"><button data-saveprice="${esc(p.name)}">保存</button></div>`).join('')}</div><div class="card"><h3>売上記録</h3><div id="salesList">${(state.sales||[]).slice().reverse().map((s,i)=>`<div class="item"><b>${esc(s.date)}　${esc(s.product)}</b><div>数量 ${s.qty} × ¥${yen(s.price)} = <b>¥${yen(s.amount)}</b></div><div class="muted">${s.taxRate?((s.takeout?'テイクアウト':'店内')+'・消費税'+s.taxRate+'%（税込）'):''} ${esc(s.staff||'')}</div><div class="actions"><button class="sub" data-editsale="${state.sales.length-1-i}">編集</button><button class="danger" data-delsale="${state.sales.length-1-i}">この売上を取消</button></div></div>`).join('')||'<p class="muted">売上記録はまだありません。</p>'}</div></div>`;
}
function outingUI(){const groups=state.outingCases||[];return `<div class="card outing-page"><h2>出店用チェックリスト</h2><p class="muted">出店の日に使う専用ページです。毎日の業務チェックとは分けて管理します。</p><section class="outing-section"><h3 class="outing-heading"><span>01</span> 出店当日のチェック</h3><p class="muted">持ち物ごとの在庫数を確認できます。</p><div id="outingCheckList">${groups.map((group,gi)=>`<section class="outing-check-case"><h4>${esc(group.name||'未分類')}</h4>${(group.items||[]).map((x,i)=>`<label class="outing-check-row"><input type="checkbox" data-outing-check data-group-index="${gi}" data-item-index="${i}" ${x.checked?'checked':''}><span class="outing-check-name">${esc(x.name||'品目未入力')}</span><span class="outing-check-qty">在庫数：${x.qty!==''&&x.qty!=null?esc(x.qty):'未入力'}</span></label>`).join('')||'<p class="muted">まだ品目がありません。</p>'}</section>`).join('')||'<p class="muted">下の「持ち物・分類の編集」から項目を追加してください。</p>'}</div><button type="button" class="sub" id="resetOutingChecks">チェックをすべて外す</button></section><section class="outing-section outing-edit-section"><h3 class="outing-heading"><span>02</span> 持ち物・分類の編集</h3><p class="muted">分類名をタップすると中身が開きます。開いた分類の中でまとめて編集できます。</p><div id="outingEditor">${groups.map((group,gi)=>`<details class="item outing-case" data-case-index="${gi}"><summary class="outing-editor-summary"><b>${esc(group.name||'未分類')}</b><span>${(group.items||[]).length}項目</span></summary><div class="outing-editor-content"><div class="outing-editor-title"><input data-outing-case-name value="${esc(group.name||'')}" placeholder="分類名"><button type="button" class="danger" data-outing-case-delete="${gi}">分類削除</button></div>${(group.items||[]).map((x,i)=>`<div class="outing-row" data-item-index="${i}"><div class="row"><input data-outing-name value="${esc(x.name||'')}" placeholder="持ち物名"><input data-outing-qty type="number" min="0" step="1" value="${esc(x.qty??'')}" placeholder="在庫数"></div><button type="button" class="danger" data-outing-delete="${i}">この項目を削除</button></div>`).join('')}<button type="button" class="sub" data-outing-add-item="${gi}">この分類に項目を追加</button></div></details>`).join('')||'<p class="muted">分類がまだありません。</p>'}</div><button type="button" class="sub" id="addOutingCase">分類を追加</button></section></div>`;}
function recipesUI(){
 const products=master.products||[];
 return `<div class="card"><h2>商品・レシピ管理</h2><h3>商品を追加</h3><div class="row"><input id="newProduct" placeholder="商品名"><input id="newCategory" placeholder="カテゴリ"></div><button id="addProduct">商品を追加</button><h3>登録済み商品</h3><select id="recipeProduct"><option value="">商品を選択</option>${products.map(p=>`<option value="${esc(p.name)}">${esc(p.name)}</option>`).join('')}</select><div id="recipeEditor"><p class="muted">商品を選ぶと現在のレシピが表示されます。</p></div></div>`;
}
function recipeEditorHTML(name){
 const rows=master.recipes?.[name]||[];
 return `<h3>${esc(name)} の材料</h3>${rows.map((r,i)=>`<div class="row recipe-row"><input data-rname="${i}" value="${esc(r.ingredient)}" placeholder="材料名"><input data-ramount="${i}" type="number" step="0.01" value="${r.amount}" placeholder="使用量"><input data-runit="${i}" value="${esc(r.unit||'')}" placeholder="単位"><button class="danger" data-rdel="${i}">削除</button></div>`).join('')}<h3>材料を追加</h3><div class="row"><input id="newIngredient" placeholder="材料名"><input id="newAmount" type="number" min="0" step="0.01" placeholder="使用量"><input id="newUnit" placeholder="単位"></div><div class="actions"><button id="addIngredient">材料を追加</button><button id="saveRecipe">レシピを保存</button></div><p class="muted">ここで登録した材料と使用量が、売上登録時の在庫減算に使われます。材料名は在庫管理の名称と一致させてください。</p>`;
}
function wireDailyTaskChecks(date){document.querySelectorAll('.daily-task').forEach(input=>{input.onchange=async()=>{state.dailyTaskDone=state.dailyTaskDone||{};const done=new Set(state.dailyTaskDone[date]||[]);if(input.checked)done.add(input.value);else done.delete(input.value);state.dailyTaskDone[date]=[...done];await save();await syncNtfyReminder(date);$('#dailyReminder').innerHTML=dailyReminderHTML(date);wireReminderTime();};});}
function wireDailyTaskPriorities(date){document.querySelectorAll('.taskPriority').forEach(select=>select.onchange=async()=>{state.dailyTaskPriorities=state.dailyTaskPriorities||{};state.dailyTaskPriorities[date]=state.dailyTaskPriorities[date]||{};state.dailyTaskPriorities[date][select.dataset.task]=select.value;try{await setDoc(doc(db,'shared','appData'),{dailyTaskPriorities:state.dailyTaskPriorities,updatedAt:serverTimestamp()},{merge:true});}catch(e){alert('優先順位を保存できませんでした: '+e.message);return;}$('#todayTasks').innerHTML=dailyTaskRows(date);wireDailyTaskChecks(date);wireDailyTaskDeletes(date);});}
function wireDailyTaskDeletes(date){document.querySelectorAll('[data-delete-daily-task]').forEach(b=>b.onclick=async()=>{const name=b.dataset.deleteDailyTask;state.dailyCheckTasks[date]=(state.dailyCheckTasks[date]||[]).filter(t=>t!==name);if(state.dailyTaskPriorities?.[date])delete state.dailyTaskPriorities[date][name];await save();await syncNtfyReminder(date);$('#todayTasks').innerHTML=dailyTaskRows(date);wireDailyTaskChecks(date);wireDailyTaskPriorities(date);wireDailyTaskDeletes(date);});}
async function ensureNtfyTopic(){
 if(state.ntfyTopic)return state.ntfyTopic;
 const bytes=new Uint8Array(24);crypto.getRandomValues(bytes);
 const topic='polepole-'+Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 await setDoc(doc(db,'shared','appData'),{ntfyTopic:topic,updatedAt:serverTimestamp()},{merge:true});
 state.ntfyTopic=topic;
 return topic;
}
async function scheduleNtfyReminder(date,time){
 const target=new Date(date+'T'+time+':00+09:00');
 const now=Date.now();
 if(!Number.isFinite(target.getTime()))throw new Error('通知時刻を確認してください');
 const remaining=target.getTime()-now;
 // If the selected time is now (within 5 minutes), publish immediately instead of rejecting it.
 if(remaining< -5*60*1000)throw new Error('設定時刻を過ぎています。今すぐ通知する場合は現在時刻に近い時刻を選んでください');
 if(remaining>3*24*60*60*1000)throw new Error('ntfyの予約通知は3日先までです。3日以内の日付で設定してください');
 const topic=await ensureNtfyTopic();
 // Send a CORS-simple text/plain POST to ntfy's JSON publishing endpoint.
 // Custom headers (At/Title/Timezone) trigger Safari preflight failures.
 const payload={
  topic,
  title:'POLEPOLE CAFE｜業務チェック',
  message:'今日やることの確認時間です。POLEPOLE CAFEスタッフアプリを開いてください。',
  timezone:'Asia/Tokyo'
 };
 if(remaining>0)payload.delay=target.toISOString();
 const response=await fetch('https://ntfy.sh/',{
  method:'POST',
  headers:{'Content-Type':'text/plain;charset=UTF-8'},
  body:JSON.stringify(payload)
 });
 if(!response.ok)throw new Error('通知予約に失敗しました（'+response.status+'）');
 return topic;
}
async function syncNtfyReminder(date){
 const time=state.dailyReminderTimes?.[date]||'';
 if(!time||!state.ntfyTopic)return;
 const tasksForDay=state.dailyCheckTasks?.[date]||[];
 const done=new Set(state.dailyTaskDone?.[date]||[]);
 const pending=tasksForDay.filter(task=>!done.has(task));
 const endpoint='https://ntfy.sh/'+encodeURIComponent(state.ntfyTopic)+'/pole-reminder-'+encodeURIComponent(date);
 if(!pending.length){
  const response=await fetch(endpoint,{method:'DELETE'});
  if(!response.ok&&response.status!==404)throw new Error('予約通知を取り消せませんでした（'+response.status+'）');
  return;
 }
 const target=new Date(date+'T'+time+':00+09:00');
 if(target.getTime()<=Date.now()||target.getTime()-Date.now()>3*24*60*60*1000)return;
 await scheduleNtfyReminder(date,time);
}
function wireReminderTime(){
 const input=$('#dailyReminderTime'),button=$('#saveReminderTime');
 if(button)button.onclick=async()=>{
  const date=$('#workdate').value,time=input.value;
  if(!time){alert('通知時刻を選択してください');return;}
  try{
   state.dailyReminderTimes=state.dailyReminderTimes||{};
   state.dailyReminderTimes[date]=time;
   await ensureNtfyTopic();
   await save();
   await syncNtfyReminder(date);
   $('#dailyReminder').innerHTML=dailyReminderHTML(date);
   wireReminderTime();
   alert('通知を予約しました。スタッフ全員が同じ通知先をntfyアプリに登録すると、設定時刻に通知されます。');
  }catch(e){console.error(e);alert('通知を予約できませんでした：'+e.message);}
 };
 const copyButton=$('#copyNtfyTopic');
 if(copyButton)copyButton.onclick=async()=>{try{await navigator.clipboard.writeText(state.ntfyTopic||'');alert('通知先をコピーしました');}catch(e){prompt('この通知先をコピーしてください',state.ntfyTopic||'');}};
 const openButton=$('#openNtfyApp');
 if(openButton)openButton.onclick=()=>window.open('https://apps.apple.com/jp/app/ntfy/id1625396347','_blank','noopener');
}
let checkDraftTimer=null;
async function saveCheckDraft(){clearTimeout(checkDraftTimer);if(!user||!$('#workdate'))return;const date=$('#workdate').value;if(!date)return;state.checkDrafts=state.checkDrafts||{};state.checkDrafts[date]={staff:$('#staff').value,change:document.querySelector('input[name=change]:checked')?.value||'',changeAmount:$('#exchangeAmount').value,overview:$('#overview').value,orderShare:$('#orderShare').value,updatedAt:new Date().toISOString()};await save();}
function wireCheckDrafts(){const schedule=()=>{clearTimeout(checkDraftTimer);checkDraftTimer=setTimeout(()=>saveCheckDraft().catch(e=>console.error('自動保存失敗',e)),500);};['staff','exchangeAmount','overview','orderShare'].forEach(id=>{const node=$('#'+id);if(node)node.addEventListener('input',schedule);});document.querySelectorAll('input[name=change]').forEach(node=>node.addEventListener('change',()=>{const wrap=$('#exchangeAmountWrap');if(wrap)wrap.hidden=node.value!=='有り'||!node.checked;schedule();}));}
function wire(){
 let el=id=>document.getElementById(id);
 if(tab==='check'){
  el('addEverydayTask').onclick=async()=>{const name=el('newEverydayTask').value.trim();if(!name){alert('項目名を入力してください');return}if(everydayTasks().includes(name)){alert('同じ項目がすでにあります');return}state.everydayTaskExtras=[...(state.everydayTaskExtras||[]),name];await save();render()};
  document.querySelectorAll('[data-delete-everyday]').forEach(b=>b.onclick=async()=>{const name=b.dataset.deleteEveryday;if(!confirm(`「${name}」を毎日やることから削除しますか？`))return;state.everydayTaskExtras=(state.everydayTaskExtras||[]).filter(t=>t!==name);await save();render()});
  el('addCheckTask').onclick=async()=>{const name=el('newCheckTask').value.trim(),date=el('workdate').value;if(!name){alert('チェック項目名を入力してください');return}if(tasks.includes(name)||(state.dailyCheckTasks?.[date]||[]).includes(name)){alert('同じ項目がすでにあります');return}state.dailyCheckTasks=state.dailyCheckTasks||{};state.dailyCheckTasks[date]=[...(state.dailyCheckTasks[date]||[]),name];render();try{await save();}catch(e){alert('今日やることの保存に失敗しました: '+e.message);return}syncNtfyReminder(date).catch(e=>console.error('通知の更新に失敗しました',e));};
  document.querySelectorAll('[data-delete-daily-task]').forEach(b=>b.onclick=async()=>{const date=el('workdate').value,name=b.dataset.deleteDailyTask;state.dailyCheckTasks[date]=(state.dailyCheckTasks[date]||[]).filter(t=>t!==name);await save();await syncNtfyReminder(date);render()});
  el('workdate').onchange=async()=>{await saveCheckDraft();const date=el('workdate').value,draft=state.checkDrafts?.[date]||{};el('staff').value=draft.staff||'';el('overview').value=draft.overview||'';el('orderShare').value=draft.orderShare||'';el('exchangeAmount').value=draft.changeAmount??'';document.querySelectorAll('input[name=change]').forEach(r=>r.checked=r.value===(draft.change||''));el('exchangeAmountWrap').hidden=draft.change!=='有り';el('checkSalesSummary').innerHTML=checkSalesHTML(date);el('todayTasks').innerHTML=dailyTaskRows(date);el('dailyReminder').innerHTML=dailyReminderHTML(date);wireReminderTime();wireDailyTaskChecks(date);wireDailyTaskPriorities(date);wireDailyTaskDeletes(date)};
  wireCheckDrafts();wireReminderTime();wireDailyTaskChecks(el('workdate').value);wireDailyTaskPriorities(el('workdate').value);document.querySelectorAll('input[name=change]').forEach(r=>r.onchange=()=>{el('exchangeAmountWrap').hidden=r.value!=='有り'||!r.checked;});
  el('saveCheck').onclick=async()=>{await saveCheckDraft();const date=el('workdate').value,labels=[...everydayTasks(),...new Set([...(state.dailyTaskDone?.[date]||[]),...(state.dailyCheckTasks?.[date]||[])])];let done=[...new Set([...document.querySelectorAll('.task:checked')].map(x=>x.value).concat(state.dailyTaskDone?.[date]||[]))],priority=Object.fromEntries([...document.querySelectorAll('.taskPriority')].map(x=>[x.dataset.task,x.value])),c={date,staff:el('staff').value,done,priority,taskLabels:labels,change:document.querySelector('input[name=change]:checked')?.value||'',changeAmount:Number(el('exchangeAmount')?.value||0),overview:el('overview').value,orderShare:el('orderShare').value};state.checklists.push(c);delete state.checkDrafts?.[date];await save();alert('保存しました')};
  el('shareCheck').onclick=()=>{
   const date=el('workdate').value;
   const msg=['【POLEPOLE CAFE 業務報告】','日付：'+date,'担当：'+el('staff').value,...checklistShareLines(date,[...document.querySelectorAll('.task:checked')].map(x=>x.value).concat(state.dailyTaskDone?.[date]||[]),[...everydayTasks(),...(state.dailyCheckTasks?.[date]||[])],{...(state.dailyTaskPriorities?.[date]||{}),...Object.fromEntries([...document.querySelectorAll('.taskPriority')].map(x=>[x.dataset.task,x.value]))}),'🔴【両替報告】','両替：'+(document.querySelector('input[name=change]:checked')?.value==='有り'?'あり':'なし')+(document.querySelector('input[name=change]:checked')?.value==='有り'?'\n両替金額：¥'+yen(el('exchangeAmount')?.value||0):''),'概況：'+(el('overview').value||''),'共有・発注：'+(el('orderShare').value||''),...salesShareLines(date)].join('\n');
   window.location.href='https://line.me/R/share?text='+encodeURIComponent(msg);
  };
 }
 if(tab==='records'){
  const filterRecords=()=>{
   const q=(el('recordsSearch')?.value||'').trim().toLocaleLowerCase();
   const category=el('recordsCategory')?.value||'all';
   let visible=0,total=0;
   document.querySelectorAll('[data-record-section]').forEach(section=>{
    const type=section.dataset.recordSection;
    let sectionVisible=0;
    section.querySelectorAll('[data-record-entry]').forEach(entry=>{
     total++;
     const match=(category==='all'||category===type)&&(!q||entry.textContent.toLocaleLowerCase().includes(q));
     entry.hidden=!match;
     if(match){visible++;sectionVisible++;}
    });
    section.hidden=category!=='all'&&category!==type||sectionVisible===0;
    const count=section.querySelector('.record-count');
    if(count)count.textContent=sectionVisible+'件';
    if(q&&sectionVisible) section.open=true;
   });
   const result=el('recordsResultCount');
   if(result)result.textContent=q||category!=='all'?`該当 ${visible}件 / 全${total}件`:`全${total}件を表示しています`;
  };
  el('recordsSearch').oninput=filterRecords;
  el('recordsCategory').onchange=filterRecords;
  el('clearRecordsSearch').onclick=()=>{el('recordsSearch').value='';el('recordsCategory').value='all';document.querySelectorAll('[data-record-section]').forEach(s=>s.open=false);filterRecords();};
  filterRecords();
  document.querySelectorAll('[data-edit-check]').forEach(b=>b.onclick=async()=>{
   const i=Number(b.dataset.editCheck),v=state.checklists[i];if(!v)return;
   const oldLabels=v.taskLabels||tasks,oldDone=v.done||[];
   const date=prompt('日付（YYYY-MM-DD）',v.date||'');if(date===null)return;
   const staff=prompt('担当者',v.staff||'');if(staff===null)return;
   const labelsText=prompt('チェック項目（1行に1項目）',oldLabels.join('\\n'));if(labelsText===null)return;
   const taskLabels=[...new Set(labelsText.split(/\\r?\\n/).map(x=>x.trim()).filter(Boolean))];
   const doneText=prompt('完了した項目（1行に1項目）',oldDone.filter(x=>taskLabels.includes(x)).join('\\n'));if(doneText===null)return;
   const done=[...new Set(doneText.split(/\\r?\\n/).map(x=>x.trim()).filter(x=>taskLabels.includes(x)))];
   const priorityText=prompt('優先順位（項目名=優先順位、1行に1項目）',taskLabels.filter(t=>v.priority?.[t]).map(t=>t+'='+v.priority[t]).join('\\n'));if(priorityText===null)return;
   const priority={};priorityText.split(/\\r?\\n/).forEach(line=>{const p=line.indexOf('=');if(p<0)return;const name=line.slice(0,p).trim(),value=line.slice(p+1).trim();if(taskLabels.includes(name)&&['必須（今日中）','できれば今日','後回しOK','通常'].includes(value))priority[name]=value;});
   const overview=prompt('概況',v.overview||'');if(overview===null)return;
   const orderShare=prompt('共有・発注',v.orderShare||'');if(orderShare===null)return;
   const change=prompt('両替（有り／無し）',v.change||'');if(change===null)return;
   const amount=prompt('両替金額',String(v.changeAmount??0));if(amount===null)return;
   state.checklists[i]={...v,date,staff,taskLabels,done,priority,overview,orderShare,change,changeAmount:Number(amount)||0};
   await save();render();
  });
  document.querySelectorAll('[data-edit-stock]').forEach(b=>b.onclick=async()=>{
   const i=Number(b.dataset.editStock),v=state.stockAdjust[i];if(!v)return;
   const name=prompt('在庫品目',v.name||'');if(name===null)return;
   const deltaText=prompt('数量（入庫は＋、廃棄は－）',String(v.delta??0));if(deltaText===null)return;
   const delta=Number(deltaText);if(!Number.isFinite(delta)){alert('数量は数字で入力してください');return}
   const type=prompt('内容',v.type||'');if(type===null)return;
   const date=prompt('日付',v.date||'');if(date===null)return;
   if(v.name!==name){if(master.stock[v.name])master.stock[v.name].current-=Number(v.delta||0);if(master.stock[name])master.stock[name].current+=delta;}
   else if(master.stock[name])master.stock[name].current+=delta-Number(v.delta||0);
   state.stockAdjust[i]={...v,name,delta,type,date};await save();render();
  });
  document.querySelectorAll('[data-edit-prep]').forEach(b=>b.onclick=async()=>{
   const i=Number(b.dataset.editPrep),v=state.prep[i];if(!v)return;
   const name=prompt('仕込み品目',v.name||'');if(name===null)return;
   const qty=prompt('数量',v.qty||'');if(qty===null)return;
   const staff=prompt('担当者',v.staff||'');if(staff===null)return;
   const note=prompt('メモ',v.note||'');if(note===null)return;
   const status=prompt('状態（未完了／完了）',v.status||'未完了');if(status===null)return;
   const date=prompt('日付',v.date||'');if(date===null)return;
   state.prep[i]={...v,name,qty,staff,note,status,date};await save();render();
  });
  document.querySelectorAll('[data-edit-record-sale]').forEach(b=>b.onclick=()=>{
   const i=Number(b.dataset.editRecordSale);tab='sales';render();
   const edit=document.querySelector('[data-editsale="'+i+'"]');if(edit)edit.click();
  });
  document.querySelectorAll('[data-share-saved-check]').forEach(b=>b.onclick=()=>{
   const c=state.checklists[Number(b.dataset.shareSavedCheck)];if(!c)return;
   const msg=['【POLEPOLE CAFE 業務報告】','日付：'+c.date,'担当：'+(c.staff||''),...checklistShareLines(c.date,c.done||[],c.taskLabels||[],c.priority||{}),'🔴【両替報告】','両替：'+(c.change==='有り'?'あり':c.change==='無し'?'なし':'未入力')+(c.change==='有り'?'\n両替金額：¥'+yen(c.changeAmount||0):''),'概況：'+(c.overview||''),'共有・発注：'+(c.orderShare||''),...salesShareLines(c.date)].join('\n');
   window.location.href='https://line.me/R/share?text='+encodeURIComponent(msg);
  });
 }
 if(tab==='stock'){
  document.querySelectorAll('[data-stock]').forEach(b=>b.onclick=async()=>{let n=b.dataset.name,q=Number(el('qty-'+encodeURIComponent(n)).value||0);if(!q)return;let d=b.dataset.stock==='in'?q:-q;master.stock[n].current+=d;state.stockAdjust.push({name:n,delta:d,type:b.dataset.stock==='in'?'入庫':'廃棄',date:new Date().toLocaleString('ja-JP')});await save();render()});
  el('stockSearch').oninput=()=>document.querySelectorAll('.stockrow').forEach(r=>r.hidden=!r.textContent.toLowerCase().includes(el('stockSearch').value.toLowerCase()));
 }
 if(tab==='sales'){
  el('salesDate').onchange=()=>{const date=el('salesDate').value;el('evaSummary').innerHTML=evaSummaryHTML(date);el('evaPamphlets').value=state.evaPamphlets?.[date]??0;};
  el('evaPamphlets').onchange=async()=>{const date=el('salesDate').value;state.evaPamphlets=state.evaPamphlets||{};state.evaPamphlets[date]=Math.max(0,Math.floor(Number(el('evaPamphlets').value||0)));await save();};
  const loadSaleEntry=()=>{
   const p=el('salesProduct').value,date=el('salesDate').value,takeout=el('salesTakeout').checked;
   const rows=(state.sales||[]).filter(x=>x.date===date&&x.product===p&&!!x.takeout===takeout);
   if(rows.length){
    const qty=rows.reduce((n,x)=>n+Number(x.qty||0),0);
    const amount=rows.reduce((n,x)=>n+Number(x.amount||0),0);
    el('salesQty').value=qty;
    el('salesPrice').value=rows[rows.length-1].price??Math.round(amount/Math.max(1,qty));
    el('recordSale').textContent='保存内容を更新';
   }else{
    el('salesQty').value=1;
    el('salesPrice').value=state.prices?.[p]??'';
    el('recordSale').textContent='売上を登録・在庫を減らす';
   }
   updateSalesTaxLabel();
  };
  el('salesDate').onchange=()=>{const date=el('salesDate').value;el('evaSummary').innerHTML=evaSummaryHTML(date);el('evaPamphlets').value=state.evaPamphlets?.[date]??0;loadSaleEntry();};
  el('salesProduct').onchange=loadSaleEntry;
  el('salesTakeout').onchange=loadSaleEntry;
  updateSalesTaxLabel();
  document.querySelectorAll('[data-saveprice]').forEach(b=>b.onclick=async()=>{let p=b.dataset.saveprice,inp=document.querySelector(`[data-price="${CSS.escape(p)}"]`),v=Number(inp.value);if(inp.value===''||v<0){alert('価格を入力してください');return}state.prices[p]=v;await save();alert('価格を保存しました')});
  el('recordSale').onclick=async()=>{
   const p=el('salesProduct').value,q=Number(el('salesQty').value),price=Number(el('salesPrice').value),date=el('salesDate').value,takeout=el('salesTakeout').checked;
   if(!p||!date||!Number.isInteger(q)||q<1||el('salesPrice').value===''||price<0){alert('商品・日付・数量・販売価格を確認してください');return}
   if(editingSaleIndex!==null){
    const old=state.sales[editingSaleIndex];
    if(!old){editingSaleIndex=null;alert('修正する売上が見つかりません。');return}
    const delta=q-Number(old.qty||0),oldRecipe=master.recipes?.[old.product]||[],newRecipe=master.recipes?.[p]||[];
    const applyStock=(recipe,multiplier,label)=>{for(const r of recipe){if(master.stock[r.ingredient]&&Number(r.amount)){const d=Number(r.amount)*multiplier;master.stock[r.ingredient].current+=d;state.stockAdjust.push({name:r.ingredient,delta:d,type:label+':'+p,date:new Date().toLocaleString('ja-JP')});}}};
    if(old.product===p){
     if(newRecipe.length)applyStock(newRecipe,-delta,'売上修正');
     else if(master.stock[p]&&delta){master.stock[p].current-=delta;state.stockAdjust.push({name:p,delta:-delta,type:'売上修正:'+p,date:new Date().toLocaleString('ja-JP')});}
    }
    else{
     if(oldRecipe.length)applyStock(oldRecipe,Number(old.qty||0),'売上商品変更取消');
     else if(master.stock[old.product]){master.stock[old.product].current+=Number(old.qty||0);state.stockAdjust.push({name:old.product,delta:Number(old.qty||0),type:'売上商品変更取消',date:new Date().toLocaleString('ja-JP')});}
     if(newRecipe.length)applyStock(newRecipe,-q,'売上商品変更');
     else if(master.stock[p]){master.stock[p].current-=q;state.stockAdjust.push({name:p,delta:-q,type:'売上商品変更',date:new Date().toLocaleString('ja-JP')});}
    }
    const taxRate=salesTaxRate(p,takeout),amount=q*price,taxAmount=Math.round(amount*taxRate/(100+taxRate));
    state.sales[editingSaleIndex]={...old,date,product:p,qty:q,price,amount,takeout,taxRate,taxAmount};
    state.prices[p]=price;editingSaleIndex=null;await save();alert('売上を修正しました。在庫も差分を反映しました。');render();return;
   }
   const matching=(state.sales||[]).map((x,i)=>({...x,_i:i})).filter(x=>x.date===date&&x.product===p&&!!x.takeout===takeout);
   const oldQty=matching.reduce((n,x)=>n+Number(x.qty||0),0);
   const delta=q-oldQty;
   const recipe=master.recipes?.[p]||[];
   if(recipe.length&&recipe.some(r=>!master.stock[r.ingredient]||!Number(r.amount))){if(!confirm('レシピに在庫未登録の材料、または使用量0の材料があります。このまま売上だけ登録しますか？'))return}
   const adjustStock=(name,d)=>{if(!d)return;state.stockAdjust.push({name,delta:d,type:'売上修正:'+p,date:new Date().toLocaleString('ja-JP')})};
   for(const r of recipe){if(master.stock[r.ingredient]&&Number(r.amount)){const d=-Number(r.amount)*delta;master.stock[r.ingredient].current+=d;adjustStock(r.ingredient,d)}}
   if(!recipe.length&&master.stock[p]){master.stock[p].current-=delta;adjustStock(p,-delta)}
   state.prices[p]=price;
   const taxRate=salesTaxRate(p,takeout),amount=q*price,taxAmount=Math.round(amount*taxRate/(100+taxRate));
   const entry={date,product:p,qty:q,price,amount,takeout,taxRate,taxAmount,staff:user?.email||'',createdAt:new Date().toISOString()};
   if(matching.length){const first=matching[0]._i;state.sales=state.sales.filter((x,i)=>!matching.some(m=>m._i===i));state.sales.splice(first,0,entry);}else state.sales.push(entry);
   await save();alert(matching.length?'保存済みの売上を更新しました。二重登録はしていません。':'売上を登録しました。在庫も更新しました。');render();
  };
  document.querySelectorAll('[data-editsale]').forEach(b=>b.onclick=()=>{
   const index=Number(b.dataset.editsale),sale=state.sales[index];if(!sale)return;
   editingSaleIndex=index;
   el('salesDate').value=sale.date;
   el('salesProduct').value=sale.product;
   el('salesTakeout').checked=!!sale.takeout;
   el('salesQty').value=sale.qty;
   el('salesPrice').value=sale.price;
   updateSalesTaxLabel();
   el('recordSale').textContent='修正を保存';
   el('salesDate').scrollIntoView({behavior:'smooth',block:'center'});
  });
  document.querySelectorAll('[data-delsale]').forEach(b=>b.onclick=async()=>{const index=Number(b.dataset.delsale),sale=state.sales[index];if(!sale)return;if(!confirm(`「${sale.date} ${sale.product} ×${sale.qty}・¥${yen(sale.amount)}」の売上を削除しますか？在庫も元に戻します。`))return;const recipe=master.recipes?.[sale.product]||[];const restore=(name,delta)=>{if(!delta)return;master.stock[name].current+=delta;state.stockAdjust.push({name,delta,type:'売上取消:'+sale.product,date:new Date().toLocaleString('ja-JP')});};if(recipe.length){for(const r of recipe){if(master.stock[r.ingredient]&&Number(r.amount))restore(r.ingredient,Number(r.amount)*Number(sale.qty||0));}}else if(master.stock[sale.product]){restore(sale.product,Number(sale.qty||0));}state.sales.splice(index,1);await save();render();});
 }
 if(tab==='outing'){
  const readOuting=()=>state.outingCases=[...document.querySelectorAll('.outing-case')].map((section,gi)=>({name:section.querySelector('[data-outing-case-name]').value,items:[...section.querySelectorAll('.outing-row')].map((row,ii)=>({name:row.querySelector('[data-outing-name]').value,qty:row.querySelector('[data-outing-qty]').value,note:row.querySelector('[data-outing-note]')?.value||'',checked:document.querySelector(`[data-outing-check][data-group-index="${gi}"][data-item-index="${ii}"]`)?.checked||false}))}));
  const persistOuting=async()=>{readOuting();await save();};
  const rerenderOuting=async(opened=[],focusSelector='')=>{await save();render();document.querySelectorAll('.outing-case').forEach((section,i)=>section.open=opened.includes(i));if(focusSelector){const target=document.querySelector(focusSelector);target?.focus();target?.scrollIntoView({behavior:'smooth',block:'center'});}};
  document.querySelectorAll('[data-outing-case-name],[data-outing-name],[data-outing-qty],[data-outing-note]').forEach(input=>input.onchange=async()=>{const opened=[...document.querySelectorAll('.outing-case')].map((x,i)=>x.open?i:-1).filter(i=>i>=0);await persistOuting();render();document.querySelectorAll('.outing-case').forEach((x,i)=>x.open=opened.includes(i));});
  document.querySelectorAll('[data-outing-check]').forEach(input=>input.onchange=async()=>{const gi=Number(input.dataset.groupIndex),ii=Number(input.dataset.itemIndex);if(state.outingCases[gi]?.items?.[ii]){state.outingCases[gi].items[ii].checked=input.checked;await save();}});
  document.querySelectorAll('[data-outing-delete]').forEach(button=>button.onclick=async()=>{readOuting();const gi=Number(button.closest('.outing-case').dataset.caseIndex),ii=Number(button.dataset.outingDelete);state.outingCases[gi].items.splice(ii,1);await rerenderOuting([gi]);});
  document.querySelectorAll('[data-outing-case-delete]').forEach(button=>button.onclick=async()=>{readOuting();const gi=Number(button.dataset.outingCaseDelete);if(!confirm('この分類と中の項目を削除しますか？'))return;state.outingCases.splice(gi,1);const opened=[...document.querySelectorAll('.outing-case')].map((x,i)=>x.open&&i!==gi?(i>gi?i-1:i):-1).filter(i=>i>=0);await rerenderOuting(opened);});
  document.querySelectorAll('[data-outing-add-item]').forEach(button=>button.onclick=async()=>{readOuting();const gi=Number(button.dataset.outingAddItem);state.outingCases[gi].items.push({name:'',qty:'',note:'',checked:false});const nextIndex=state.outingCases[gi].items.length-1;await rerenderOuting([gi],`.outing-case[data-case-index="${gi}"] .outing-row[data-item-index="${nextIndex}"] [data-outing-name]`);});
  el('addOutingCase').onclick=async()=>{const name=prompt('分類名を入力してください（例：カトラリー）');if(!name||!name.trim())return;readOuting();state.outingCases.push({name:name.trim(),items:[]});const gi=state.outingCases.length-1;await rerenderOuting([gi],`.outing-case[data-case-index="${gi}"] [data-outing-case-name]`);};
  el('resetOutingChecks').onclick=async()=>{readOuting();state.outingCases=state.outingCases.map(group=>({...group,items:group.items.map(x=>({...x,checked:false}))}));await save();render();};
 }
 if(tab==='recipes'){
  el('addProduct').onclick=async()=>{let name=el('newProduct').value.trim(),category=el('newCategory').value.trim();if(!name){alert('商品名を入力してください');return}if(master.products.some(p=>p.name===name)){alert('同じ商品名が登録済みです');return}master.products.push({name,category});await save();render();el('recipeProduct').value=name;el('recipeEditor').innerHTML=recipeEditorHTML(name);wireRecipeEditor(name)};
  el('recipeProduct').onchange=()=>{let name=el('recipeProduct').value;el('recipeEditor').innerHTML=name?recipeEditorHTML(name):'<p class="muted">商品を選ぶと現在のレシピが表示されます。</p>';if(name)wireRecipeEditor(name)};
 }
 if(tab==='prep'){el('addPrep').onclick=async()=>{state.prep.push({name:el('prepName').value,qty:el('prepQty').value,staff:el('prepStaff').value,note:el('prepNote').value,status:'未完了',date:new Date().toLocaleString('ja-JP')});await save();render()};document.querySelectorAll('[data-prepdone]').forEach(b=>b.onclick=async()=>{state.prep[+b.dataset.prepdone].status='完了';await save();render()})}
 if(tab==='notes'){el('addNote').onclick=async()=>{state.notes.push({title:el('noteTitle').value,body:el('noteBody').value,author:user.email,date:new Date().toLocaleString('ja-JP'),createdAt:Date.now()});await save();localStorage.setItem(notesSeenKey(),String(state.notes.length));render()};document.querySelectorAll('[data-delnote]').forEach(b=>b.onclick=async()=>{state.notes.splice(+b.dataset.delnote,1);await save();render()})}
 if(tab==='manual'){
  const sections=Object.keys(master.manual||{});
  el('manualAdd').onclick=async()=>{
   const section=el('manualNewSection').value.trim(),item=el('manualNewItem').value.trim(),content=el('manualNewContent').value.trim(),caution=el('manualNewCaution').value.trim();
   if(!section||!item||!content){el('manualMsg').textContent='見出し・項目名・内容を入力してください';return}
   if(!master.manual)master.manual={};if(!Array.isArray(master.manual[section]))master.manual[section]=[];
   master.manual[section].push({item,content,caution});await save();render();
  };
  el('manualSearch').oninput=()=>{const q=el('manualSearch').value.trim().toLowerCase();document.querySelectorAll('.manual-section').forEach(d=>{let hit=!q||d.textContent.toLowerCase().includes(q);d.hidden=!hit;if(q&&hit)d.open=true})};
  document.querySelectorAll('[data-manual-edit]').forEach(b=>b.onclick=async()=>{
   const [si,ii]=b.dataset.manualEdit.split(':').map(Number),key=Object.keys(master.manual)[si],entry=master.manual[key][ii];
   const item=prompt('項目名',entry.item);if(item===null)return;
   const content=prompt('手順・内容',entry.content);if(content===null)return;
   const caution=prompt('注意事項（不要なら空欄）',entry.caution||'');if(caution===null)return;
   if(!item.trim()||!content.trim()){alert('項目名と内容は必須です');return}
   master.manual[key][ii]={item:item.trim(),content:content.trim(),caution:caution.trim()};await save();render();
  });
  document.querySelectorAll('[data-manual-delete]').forEach(b=>b.onclick=async()=>{
   const [si,ii]=b.dataset.manualDelete.split(':').map(Number),key=Object.keys(master.manual)[si];
   if(!confirm(`「${master.manual[key][ii].item}」を削除しますか？`))return;
   master.manual[key].splice(ii,1);if(!master.manual[key].length)delete master.manual[key];await save();render();
  });
 }
}
function wireRecipeEditor(name){
 const host=$('#recipeEditor');
 host.querySelectorAll('[data-rdel]').forEach(b=>b.onclick=()=>{const rows=readRecipeRows(host);rows.splice(+b.dataset.rdel,1);master.recipes[name]=rows;host.innerHTML=recipeEditorHTML(name);wireRecipeEditor(name)});
 host.querySelector('#addIngredient').onclick=()=>{const rows=readRecipeRows(host),ingredient=host.querySelector('#newIngredient').value.trim(),amount=Number(host.querySelector('#newAmount').value),unit=host.querySelector('#newUnit').value.trim();if(!ingredient||!host.querySelector('#newAmount').value||amount<=0){alert('材料名と使用量を入力してください');return}rows.push({ingredient,amount,unit});master.recipes[name]=rows;host.innerHTML=recipeEditorHTML(name);wireRecipeEditor(name)};
 host.querySelector('#saveRecipe').onclick=async()=>{master.recipes[name]=readRecipeRows(host);await save();alert('レシピを保存しました')};
}
function readRecipeRows(host){return [...host.querySelectorAll('[data-rname]')].map((x,i)=>({ingredient:x.value.trim(),amount:Number(host.querySelector(`[data-ramount="${i}"]`).value||0),unit:host.querySelector(`[data-runit="${i}"]`).value.trim()})).filter(r=>r.ingredient)}
