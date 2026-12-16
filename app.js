import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_ANON_KEY, ADMIN_EMAIL } from "./config.js";

const app = document.querySelector("#app");
const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
let currentUser = null;
let categories = [];
let videos = [];
let detailTables = [];
let editingVideo = null;
let videoDraft = null; // 既存レコードを複製して新規登録するための入力下書き
let adminVideoQuery = "";
let adminVideoPage = 1;
const ADMIN_VIDEO_PAGE_SIZE = 20;
let editingCategory = null;
let videoSort = "date-asc";
const performerFiltersByCategory = Object.create(null);
let activeFilterCategoryId = null;
const performers = ["SixTONES", "ジェシー", "京本大我", "松村北斗", "髙地優吾", "森本慎太郎", "田中樹"];
const jaCollator = new Intl.Collator("ja", { numeric: true, sensitivity: "base" });

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const dateLabel = d => d ? new Date(d+"T00:00:00").toLocaleDateString("ja-JP") : "";
const isAdmin = () => currentUser && currentUser.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase();
const path = () => location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
const setNav = admin => {
  document.querySelector("#nav-home").classList.toggle("active", !admin);
  document.querySelector("#nav-admin").classList.toggle("active", admin);
};
async function loadData(){
  const [c,v,t] = await Promise.all([
    sb.from("categories").select("*").order("sort_order").order("name"),
    sb.from("videos").select("*").order("date",{ascending:false}).order("created_at",{ascending:false}),
    sb.from("video_detail_tables").select("*").order("sort_order").order("created_at")
  ]);
  if(c.error || v.error) throw new Error(c.error?.message || v.error?.message);
  if(t.error) throw new Error(t.error.message);
  categories=c.data||[]; videos=v.data||[]; detailTables=t.data||[];
}
function childrenOf(parent){
  return categories
    .filter(c => c.parent_id === (parent || null))
    .sort((a,b) => (Number(a.sort_order)||0) - (Number(b.sort_order)||0) || jaCollator.compare(a.name,b.name));
}
function descendants(id){const out=[];const walk=x=>{childrenOf(x).forEach(c=>{out.push(c);walk(c.id)})};walk(id);return out;}
function countVideos(id){const ids=[id,...descendants(id).map(x=>x.id)];return videos.filter(v=>ids.includes(v.category_id)).length;}
function crumbs(id){
  const chain=[];let c=categories.find(x=>x.id===id);
  while(c){chain.unshift(c);c=categories.find(x=>x.id===c.parent_id)}
  return chain;
}
function categoryPath(id){return crumbs(id).map(c=>c.name).join(" / ");}
function categoryOptions(selected=""){
  const rows=[];
  const walk=(parent,depth)=>childrenOf(parent).forEach(c=>{rows.push(`<option value="${c.id}" ${c.id===selected?"selected":""}>${"　".repeat(depth)}${esc(c.name)}</option>`);walk(c.id,depth+1)});
  walk(null,0);return rows.join("");
}
function renderCategoryCards(parent){
  const rows=childrenOf(parent);
  if(!rows.length)return `<div class="empty">このカテゴリにはサブカテゴリがありません。</div>`;
  return `<div class="category-list">${rows.map(c=>`<a class="category-card" href="#/category/${c.id}"><div class="category-left"><span class="folder-icon">▱</span><div><div class="category-name">${esc(c.name)}</div><div class="category-meta">${countVideos(c.id)} VIDEOS · ${childrenOf(c.id).length} SUBCATEGORIES</div></div></div><span class="arrow">›</span></a>`).join("")}</div>`;
}
function splitOtherPerformers(value){
  return String(value || "").split(/[、,\n]/).map(x=>x.trim()).filter(Boolean);
}
function videoPerformerNames(v){
  const fixed = Array.isArray(v.performers) ? v.performers : [];
  return [...new Set([...fixed, ...splitOtherPerformers(v.other_performers)])];
}
function sortVideos(list){
  return [...list].sort((a,b)=>{
    if(videoSort.startsWith("date")){
      if(!a.date && b.date) return 1;
      if(a.date && !b.date) return -1;
      const cmp=(a.date||"").localeCompare(b.date||"");
      return videoSort==="date-asc" ? cmp : -cmp;
    }
    const aTitle=(a.title_kana||a.title||"").trim();
    const bTitle=(b.title_kana||b.title||"").trim();
    const cmp=jaCollator.compare(aTitle,bTitle);
    return videoSort==="title-asc" ? cmp : -cmp;
  });
}
function availablePerformers(list){
  const hasOther=list.some(v=>splitOtherPerformers(v.other_performers).length>0);
  return hasOther?[...performers,"他の人"]:[...performers];
}
function matchesPerformerFilter(video,name){
  if(name==="他の人") return splitOtherPerformers(video.other_performers).length>0;
  return videoPerformerNames(video).includes(name);
}
function getPerformerFilters(categoryId=activeFilterCategoryId){
  const key=String(categoryId ?? "default");
  return performerFiltersByCategory[key] || [];
}
function setPerformerFilters(categoryId, filters){
  const key=String(categoryId ?? "default");
  performerFiltersByCategory[key]=filters;
}
function filterVideosByPerformers(list, categoryId=activeFilterCategoryId){
  const filters=getPerformerFilters(categoryId);
  return filters.length ? list.filter(v=>filters.every(name=>matchesPerformerFilter(v,name))) : list;
}
function renderPerformerFilters(list, categoryId){
  const options=availablePerformers(list);
  const selected=getPerformerFilters(categoryId);
  return `<div class="performer-filter-area"><span class="filter-caption">出演者で絞り込み（複数選択可）</span><div class="performer-filter-buttons">${options.map(name=>`<button type="button" class="performer-chip ${selected.includes(name)?"selected":""}" data-performer-filter="${esc(name)}" aria-pressed="${selected.includes(name)}">${esc(name)}</button>`).join("")}</div>${selected.length?`<button type="button" class="clear-performer-filter" id="clear-performer-filter">選択をクリア</button>`:""}</div>`;
}
function renderVideoControls(list, categoryId){
  const sortBy=videoSort.split("-")[0], sortOrder=videoSort.split("-")[1]||"asc";
  return `<div class="video-controls"><label>並べ替え <select id="video-sort-by">
    <option value="date" ${sortBy==="date"?"selected":""}>日付</option>
    <option value="title" ${sortBy==="title"?"selected":""}>名前</option>
  </select></label><label>順序 <select id="video-sort-order">
    <option value="asc" ${sortOrder==="asc"?"selected":""}>昇順</option>
    <option value="desc" ${sortOrder==="desc"?"selected":""}>降順</option>
  </select></label></div>${renderPerformerFilters(list,categoryId)}`;
}
function renderVideos(list, options={}){
  const filterCategoryId=options.filterCategoryId ?? activeFilterCategoryId;
  const filtered=options.ignorePerformerFilters ? list : filterVideosByPerformers(list,filterCategoryId);
  const controls=options.showControls===false ? "" : renderVideoControls(list,filterCategoryId);
  if(!filtered.length)return `${controls}<div class="empty">該当する動画はまだ登録されていません。</div>`;
  const sorted=sortVideos(filtered);
  return `${controls}<div class="video-list">${sorted.map(v=>{
    const tableCount=detailTables.filter(t=>t.video_id===v.id).length;
    const hasTables=tableCount>0;
    const audioOnly=v.quality==="音声のみ";
    const kindIcon=audioOnly?"♫":hasTables?"▤":"▶";
    const kindLabel=hasTables?`一覧あり · ${tableCount}表`:audioOnly?"音声":"動画";
    const names=videoPerformerNames(v);
    return `<article class="video-row video-row-clickable ${hasTables?"video-row-has-tables":audioOnly?"video-row-single video-row-audio":"video-row-single video-row-video"}" data-video-detail="${v.id}" role="button" tabindex="0" aria-label="${esc(v.title)} ${hasTables?"所持動画一覧を表示":audioOnly?"音声の詳細を表示":"動画の詳細を表示"}"><div class="video-row-content"><div class="video-title-line"><span class="video-kind-icon" aria-hidden="true">${kindIcon}</span><div class="video-title">${esc(v.title)}</div><span class="video-kind-label">${kindLabel}</span>${hasTables&&audioOnly?`<span class="audio-kind-label">音声</span>`:""}</div><div class="video-sub"><span>${v.date?dateLabel(v.date):"日付未登録"}</span><span class="video-category-path">${esc(categoryPath(v.category_id))}</span></div><div class="video-performers">出演：${names.length?names.map(esc).join("・"):"未登録"}</div></div>${v.quality?`<span class="quality">${esc(v.quality)}</span>`:""}</article>`;
  }).join("")}</div>`;
}
function bindVideoControls(list, container, enableControls=true, categoryId=activeFilterCategoryId){
  if(enableControls){
    const sortBy=container.querySelector("#video-sort-by");
    const sortOrder=container.querySelector("#video-sort-order");
    const updateSort=()=>{videoSort=`${sortBy.value}-${sortOrder.value}`;container.innerHTML=renderVideos(list,{filterCategoryId:categoryId});bindVideoControls(list,container,true,categoryId)};
    if(sortBy) sortBy.addEventListener("change",updateSort);
    if(sortOrder) sortOrder.addEventListener("change",updateSort);
    container.querySelectorAll("[data-performer-filter]").forEach(button=>button.addEventListener("click",()=>{
      const name=button.dataset.performerFilter;
      const selected=getPerformerFilters(categoryId);
      setPerformerFilters(categoryId,selected.includes(name)?selected.filter(x=>x!==name):[...selected,name]);
      container.innerHTML=renderVideos(list,{filterCategoryId:categoryId});bindVideoControls(list,container,true,categoryId);
    }));
    const clear=container.querySelector("#clear-performer-filter");
    if(clear) clear.addEventListener("click",()=>{setPerformerFilters(categoryId,[]);container.innerHTML=renderVideos(list,{filterCategoryId:categoryId});bindVideoControls(list,container,true,categoryId)});
  }
  container.querySelectorAll("[data-video-detail]").forEach(row=>{
    row.addEventListener("click",()=>openVideoDetail(row.dataset.videoDetail));
    row.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();openVideoDetail(row.dataset.videoDetail)}});
  });
}
function bindRadioControls(list, container, refreshDisplay, categoryId){
  const bind=()=>{
    const sortBy=container.querySelector("#video-sort-by");
    const sortOrder=container.querySelector("#video-sort-order");
    const updateSort=()=>{
      videoSort=`${sortBy.value}-${sortOrder.value}`;
      container.innerHTML=renderVideoControls(list,categoryId);
      bind();
      refreshDisplay();
    };
    if(sortBy)sortBy.addEventListener("change",updateSort);
    if(sortOrder)sortOrder.addEventListener("change",updateSort);
    container.querySelectorAll("[data-performer-filter]").forEach(button=>button.addEventListener("click",()=>{
      const name=button.dataset.performerFilter;
      const selected=getPerformerFilters(categoryId);
      setPerformerFilters(categoryId,selected.includes(name)?selected.filter(x=>x!==name):[...selected,name]);
      container.innerHTML=renderVideoControls(list,categoryId);
      bind();
      refreshDisplay();
    }));
    const clear=container.querySelector("#clear-performer-filter");
    if(clear)clear.addEventListener("click",()=>{
      setPerformerFilters(categoryId,[]);
      container.innerHTML=renderVideoControls(list,categoryId);
      bind();
      refreshDisplay();
    });
  };
  bind();
}

function detailRowsText(rows){
  return (Array.isArray(rows)?rows:[]).map(row=>(Array.isArray(row)?row:[]).join(" | ")).join("\n");
}
function parseDetailRows(text, columnCount){
  return String(text||"").split(/\r?\n/).map(line=>line.trim()).filter(Boolean)
    .map(line=>line.split("|").map(cell=>cell.trim()).slice(0,columnCount));
}
function renderDetailTable(table){
  const columns=Array.isArray(table.columns)?table.columns:[];
  const rows=Array.isArray(table.rows)?table.rows:[];
  if(!columns.length)return "";
  return `<section class="detail-table-section"><h3>${esc(table.title||"収録内容")}</h3><div class="detail-table-scroll"><table class="detail-data-table"><thead><tr>${columns.map(c=>`<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${rows.length?rows.map(row=>`<tr>${columns.map((_,i)=>`<td>${esc((row||[])[i]||"")}</td>`).join("")}</tr>`).join(""):`<tr><td colspan="${columns.length}" class="detail-table-empty">登録内容はありません</td></tr>`}</tbody></table></div></section>`;
}
function openVideoDetail(id){
  const video=videos.find(v=>v.id===id);
  if(!video)return;
  const tables=detailTables.filter(t=>t.video_id===id).sort((a,b)=>(Number(a.sort_order)||0)-(Number(b.sort_order)||0));
  const overlay=document.createElement("div");
  overlay.className="video-detail-overlay";
  overlay.innerHTML=`<section class="video-detail-dialog" role="dialog" aria-modal="true" aria-label="${esc(video.title)}の詳細">
    <div class="video-detail-header"><div><div class="eyebrow">VIDEO DETAILS</div><h2>${esc(video.title)}</h2></div><button type="button" class="detail-close" aria-label="閉じる">×</button></div>
    <div class="video-detail-meta">${video.date?`<span>${dateLabel(video.date)}</span>`:""}${video.quality?`<span>${esc(video.quality)}</span>`:""}${videoPerformerNames(video).length?`<span>出演：${videoPerformerNames(video).map(esc).join("・")}</span>`:""}</div>
    ${video.memo?`<section class="detail-memo"><h3>備考</h3><p>${esc(video.memo).replace(/\r?\n/g,"<br>")}</p></section>`:""}
    ${tables.map(renderDetailTable).join("")}
    ${!video.memo&&!tables.length?`<p class="detail-no-extra">詳細情報はまだ登録されていません。</p>`:""}
  </section>`;
  const close=()=>overlay.remove();
  overlay.addEventListener("click",e=>{if(e.target===overlay)close()});
  overlay.querySelector(".detail-close").addEventListener("click",close);
  document.addEventListener("keydown",function escClose(e){if(e.key==="Escape"){close();document.removeEventListener("keydown",escClose)}});
  document.body.appendChild(overlay);
}
function renderDetailTableEditor(){
  if(!editingVideo?.id)return "";
  const tables=detailTables.filter(t=>t.video_id===editingVideo.id);
  return `<section class="panel detail-admin-panel"><h2>詳細画面の表</h2><p class="field-help">この動画に紐づく表を追加できます。列名はカンマ区切り、行は1行ずつ入力し、各セルを「 | 」で区切ってください。</p>
    ${tables.map(t=>`<form class="detail-table-form detail-table-existing" data-detail-table-id="${t.id}">
      <div class="field"><label>表の名前</label><input name="table_title" required value="${esc(t.title||"")}"></div>
      <div class="field"><label>列名（カンマ区切り）</label><input name="table_columns" required value="${esc((t.columns||[]).join(", "))}"></div>
      <div class="field"><label>内容（1行に1件、セルは | で区切る）</label><textarea name="table_rows" rows="4" placeholder="第1話 | タイトル">${esc(detailRowsText(t.rows))}</textarea></div>
      <div class="inline-actions"><button class="btn" type="submit">表を保存</button><button class="btn danger small" type="button" data-delete-detail-table="${t.id}">表を削除</button></div>
    </form>`).join("")}
    <form class="detail-table-form detail-table-new" id="new-detail-table-form">
      <h3>＋ 表を追加</h3>
      <div class="field"><label>表の名前</label><input name="table_title" required placeholder="例：本編・特典映像・関連バラエティ"></div>
      <div class="field"><label>列名（カンマ区切り）</label><input name="table_columns" required value="項目, タイトル" placeholder="例：話数, タイトル"></div>
      <div class="field"><label>内容（1行に1件、セルは | で区切る）</label><textarea name="table_rows" rows="3" placeholder="第1話 | 出会い&#10;第2話 | 秘密"></textarea></div>
      <button class="btn" type="submit">この表を追加</button>
    </form>
  </section>`;
}
async function saveDetailTableForm(form, tableId=null){
  const f=new FormData(form);
  const title=String(f.get("table_title")||"").trim();
  const columns=String(f.get("table_columns")||"").split(",").map(x=>x.trim()).filter(Boolean);
  if(!title||!columns.length){alert("表の名前と列名を入力してください。");return;}
  const rows=parseDetailRows(f.get("table_rows"),columns.length);
  const payload={video_id:editingVideo.id,title,columns,rows};
  const result=tableId
    ? await sb.from("video_detail_tables").update(payload).eq("id",tableId)
    : await sb.from("video_detail_tables").insert(payload);
  if(result.error){alert("表を保存できませんでした："+result.error.message);return;}
  await refresh();renderAdmin();
}

function renderHome(){
  setNav(false);
  app.innerHTML=`<section class="hero"><div><div class="eyebrow">PERSONAL VIDEO COLLECTION</div><h1>SixTONES</h1><p>動画所持リスト</p></div><div class="count">${videos.length} VIDEOS</div></section>
  <div id="home-results"><p class="section-label">CATEGORIES</p>${renderCategoryCards(null)}</div>`;
}
function renderCategory(id){
  setNav(false);
  const c=categories.find(x=>x.id===id);
  if(!c){renderHome();return;}
  activeFilterCategoryId=id;
  const chain=crumbs(id);
  const sub=renderCategoryCards(id);
  const own=videos.filter(v=>v.category_id===id);
  const isRadioCategory=c.name==="SixTONESANN"||c.name==="SixTONESのオールナイトニッポンサタデースペシャル";
  const radioCategoryIds=[id,...descendants(id).map(x=>x.id)];
  const radioVideos=isRadioCategory?videos.filter(v=>radioCategoryIds.includes(v.category_id)):own;
  app.innerHTML=`<div class="category-navigation"><a class="back-link" href="${c.parent_id?`#/category/${c.parent_id}`:"#/"}">← 1つ戻る</a><a class="top-link" href="#/">↑ トップへ戻る</a></div>
    <div class="hero"><div><nav class="crumbs" aria-label="フォルダ階層"><a href="#/">SixTONES</a>${chain.map((x,index)=>`<span class="crumb-separator">›</span>${index===chain.length-1?`<span class="current-crumb" aria-current="page">${esc(x.name)}</span>`:`<a href="#/category/${x.id}">${esc(x.name)}</a>`}`).join("")}</nav><div class="eyebrow">CATEGORY</div><h1>${esc(c.name)}</h1></div><div class="count">${countVideos(id)} VIDEOS</div></div>
    ${isRadioCategory?`<div class="search-wrap category-radio-search"><input id="radio-episode-search" type="search" placeholder="放送回の話題・キーワードで検索"></div><div id="radio-video-controls">${renderVideoControls(radioVideos,id)}</div><div id="radio-episode-search-results"></div>`:""}
    <div id="category-default-content">
      ${childrenOf(id).length?`<p class="section-label">SUBCATEGORIES</p>${sub}`:""}
      ${own.length?`<p class="section-label" style="margin-top:32px">VIDEOS · <span id="category-video-count">${filterVideosByPerformers(own,id).length}</span></p><div id="category-video-results">${renderVideos(own,{showControls:!isRadioCategory,filterCategoryId:id})}</div>`:""}
      ${!childrenOf(id).length&&!own.length&&!isRadioCategory?`<div class="empty">このカテゴリにはまだ登録がありません。</div>`:""}
    </div>`;
  const videoResults=app.querySelector("#category-video-results");
  const radioSearch=app.querySelector("#radio-episode-search");
  const radioResults=app.querySelector("#radio-episode-search-results");
  const defaultContent=app.querySelector("#category-default-content");
  if(isRadioCategory){
    const radioControls=app.querySelector("#radio-video-controls");
    const refreshRadioDisplay=()=>{
      const q=radioSearch.value.trim().toLocaleLowerCase("ja");
      if(defaultContent)defaultContent.style.display=q?"none":"";
      if(!q){
        radioResults.innerHTML="";
        const visibleOwn=filterVideosByPerformers(own,id);
        const countLabel=app.querySelector("#category-video-count");
        if(countLabel)countLabel.textContent=String(visibleOwn.length);
        if(videoResults){videoResults.innerHTML=renderVideos(visibleOwn,{showControls:false,ignorePerformerFilters:true,filterCategoryId:id});bindVideoControls(visibleOwn,videoResults,false,id);}
        return;
      }
      const matched=radioVideos.filter(v=>[v.title,v.title_kana,v.memo,v.date,v.quality,categoryPath(v.category_id),...videoPerformerNames(v)].join(" ").toLocaleLowerCase("ja").includes(q));
      const visibleMatched=filterVideosByPerformers(matched,id);
      radioResults.innerHTML=`<p class="section-label">SEARCH RESULTS · ${visibleMatched.length}</p>${renderVideos(visibleMatched,{showControls:false,ignorePerformerFilters:true,filterCategoryId:id})}`;
      bindVideoControls(visibleMatched,radioResults,false,id);
    };
    if(videoResults)bindVideoControls(own,videoResults,false,id);
    if(radioControls)bindRadioControls(radioVideos,radioControls,refreshRadioDisplay,id);
    if(radioSearch)radioSearch.addEventListener("input",refreshRadioDisplay);
  }else if(videoResults){
    bindVideoControls(own,videoResults,true,id);
  }
}

function adminVideoMatches(v, query){
  const q=String(query||"").trim().toLocaleLowerCase("ja");
  if(!q)return true;
  return [v.title,v.title_kana,v.memo,v.quality,categoryPath(v.category_id),v.date,...videoPerformerNames(v)].join(" ").toLocaleLowerCase("ja").includes(q);
}
function renderAdminVideoList(){
  const target=document.querySelector("#admin-video-list");
  if(!target)return;
  const matched=videos.filter(v=>adminVideoMatches(v,adminVideoQuery));
  const pageCount=Math.max(1,Math.ceil(matched.length/ADMIN_VIDEO_PAGE_SIZE));
  adminVideoPage=Math.min(Math.max(1,adminVideoPage),pageCount);
  const start=(adminVideoPage-1)*ADMIN_VIDEO_PAGE_SIZE;
  const pageRows=matched.slice(start,start+ADMIN_VIDEO_PAGE_SIZE);
  const countLabel=document.querySelector("#admin-video-count");
  if(countLabel)countLabel.textContent=`${matched.length}件該当 / 全${videos.length}件`;
  target.innerHTML=`${pageRows.length?pageRows.map(v=>`<div class="admin-category"><div class="row"><div class="admin-video-info"><strong>${esc(v.title)}</strong><br><small>${esc(categoryPath(v.category_id))} ${v.date?" · "+dateLabel(v.date):""} ${v.quality?" · "+esc(v.quality):""} ${videoPerformerNames(v).length?" · 出演："+videoPerformerNames(v).map(esc).join("・"):""}</small></div><div class="inline-actions"><button class="btn secondary small" data-edit-video="${v.id}">編集</button><button class="btn secondary small" data-copy-video="${v.id}">複製して追加</button><button class="btn danger small" data-delete-video="${v.id}">削除</button></div></div></div>`).join(""):`<div class="empty">${adminVideoQuery?"検索結果がありません。":"動画はまだ登録されていません。"}</div>`}
    <div class="admin-pagination"><button class="btn secondary small" id="admin-video-prev" ${adminVideoPage<=1?"disabled":""}>前へ</button><span>${adminVideoPage} / ${pageCount} ページ</span><button class="btn secondary small" id="admin-video-next" ${adminVideoPage>=pageCount?"disabled":""}>次へ</button></div>`;
  target.querySelector("#admin-video-prev").onclick=()=>{adminVideoPage--;renderAdminVideoList()};
  target.querySelector("#admin-video-next").onclick=()=>{adminVideoPage++;renderAdminVideoList()};
  target.querySelectorAll("[data-edit-video]").forEach(b=>b.onclick=()=>{editingVideo=videos.find(v=>v.id===b.dataset.editVideo);videoDraft=null;renderAdmin();document.querySelector("#video-editor").scrollIntoView({behavior:"smooth"})});
  target.querySelectorAll("[data-copy-video]").forEach(b=>b.onclick=()=>{const source=videos.find(v=>v.id===b.dataset.copyVideo);if(!source)return;editingVideo=null;videoDraft={...source,performers:[...(source.performers||[])],other_performers:null,memo:""};renderAdmin();document.querySelector("#video-editor").scrollIntoView({behavior:"smooth"})});
  target.querySelectorAll("[data-delete-video]").forEach(b=>b.onclick=async()=>{if(confirm("この動画を削除しますか？")){const {error}=await sb.from("videos").delete().eq("id",b.dataset.deleteVideo);if(error)alert(error.message);else{await refresh();renderAdmin()}}});
}
function renderAdmin(){
  setNav(true);
  if(!isAdmin()){
    app.innerHTML=`<div class="login-card"><div class="eyebrow">ADMIN ACCESS</div><h1 style="font-family:Georgia,serif;font-weight:400;font-size:34px">管理者ログイン</h1><p style="color:#888;font-size:12px;line-height:1.8">所持リストの編集には管理者ログインが必要です。</p><div class="panel"><form id="login-form"><div class="field"><label>メールアドレス</label><input name="email" type="email" autocomplete="username" required></div><div class="field"><label>パスワード</label><input name="password" type="password" autocomplete="current-password" required></div><button class="btn" type="submit">ログイン</button><div id="login-message"></div></form></div><p style="font-size:10px;color:#999">※管理者アカウントは事前にSupabaseで作成してください。</p></div>`;
    document.querySelector("#login-form").onsubmit=async e=>{
      e.preventDefault();const f=new FormData(e.currentTarget);const msg=document.querySelector("#login-message");msg.textContent="ログイン中…";
      const {data,error}=await sb.auth.signInWithPassword({email:f.get("email"),password:f.get("password")});
      if(error){msg.className="error";msg.textContent=error.message;return;}
      currentUser=data.user;
      if(!isAdmin()){await sb.auth.signOut();currentUser=null;msg.className="error";msg.textContent="このアカウントには編集権限がありません。";return;}
      await refresh();renderAdmin();
    };
    return;
  }
  const formVideo=editingVideo||videoDraft;
  app.innerHTML=`<div class="admin-shell"><div class="hero"><div><div class="eyebrow">PRIVATE MANAGEMENT</div><h1 style="font-size:38px">管理画面</h1><p>${esc(currentUser.email)} でログイン中</p></div><button class="btn secondary small" id="logout">ログアウト</button></div>
  <div class="notice">ここで追加・編集した内容は公開リストに反映されます。動画ファイル自体は登録せず、所持情報のみを管理します。</div>
  <div class="toolbar"><strong>動画管理</strong><button class="btn" id="add-video">＋ 動画を追加</button></div>
  <section class="panel" id="video-editor"><h2>${editingVideo?"動画を編集":videoDraft?"内容を引き継いで新規登録":"動画を登録"}</h2>${videoDraft?`<p class="copy-draft-note">過去の登録内容を引き継いでいます。日付はそのまま、備考は空欄から入力して「登録を追加」できます。</p>`:""}<form id="video-form">
    <div class="field"><label>動画タイトル *</label><input name="title" required value="${esc(formVideo?.title||"")}" placeholder="例：メンバーからのメッセージ"></div>
    <div class="field"><label>タイトルの読み（名前順用・任意）</label><input name="title_kana" value="${esc(formVideo?.title_kana||"")}" placeholder="例：めんばーからのめっせーじ"><small class="field-help">漢字を含むタイトルを正確な読み順にしたい場合に、ひらがなで入力してください。</small></div>
    <div class="field"><label>出演者（複数選択可・タップして選択）</label><div class="performer-options">${performers.map(x=>`<label class="performer-choice"><input type="checkbox" name="performers" value="${esc(x)}" ${(formVideo?.performers||[]).includes(x)?"checked":""}><span>${esc(x)}</span></label>`).join("")}<button type="button" id="show-other-performer" class="performer-choice other-choice">＋ 他の人</button></div><div id="other-performer-field" class="other-performer-editor ${formVideo?.other_performers?"":"hidden"}"><label>追加する出演者名</label><div class="add-other-row"><input id="other-performer-input" placeholder="名前を1人ずつ入力"><button type="button" class="btn secondary" id="add-other-performer">追加</button></div><div id="other-performer-tags" class="other-performer-tags"></div><input type="hidden" name="other_performers" id="other-performers-value" value="${esc(splitOtherPerformers(formVideo?.other_performers).join("\n"))}"></div></div>
    <div class="form-grid"><div class="field"><label>カテゴリ *</label><select name="category_id" required><option value="">カテゴリを選択</option>${categoryOptions(formVideo?.category_id||"")}</select></div><div class="field video-date-field"><label>動画の日付（投稿日・公開日）</label><input name="date" type="date" value="${esc(formVideo?.date||"")}"></div></div>
    <div class="form-grid"><div class="field"><label>画質</label><select name="quality"><option value="">未設定</option>${["1080p","720p","480p","360p","音声のみ","その他"].map(x=>`<option ${formVideo?.quality===x?"selected":""}>${x}</option>`).join("")}</select></div><div class="field"><label>備考（複数行入力可）</label><textarea name="memo" rows="4" placeholder="必要に応じて入力">${esc(formVideo?.memo||"")}</textarea></div></div>
    <div class="inline-actions"><button class="btn" type="submit">${editingVideo?"変更を保存":videoDraft?"登録を追加":"登録する"}</button>${editingVideo?`<button class="btn secondary" type="button" id="copy-as-new">この内容をもとに新規登録</button>`:""}<button class="btn secondary" type="button" id="cancel-video">クリア</button></div><div id="video-message"></div>
  </form></section>
  ${renderDetailTableEditor()}
  <div class="toolbar"><strong>カテゴリ管理</strong><button class="btn" id="add-category">＋ カテゴリを追加</button></div>
  <section class="panel" id="category-editor"><h2>${editingCategory?"カテゴリを編集":"カテゴリを追加"}</h2><form id="category-form"><div class="field"><label>カテゴリ名 *</label><input name="name" required value="${esc(editingCategory?.name||"")}" placeholder="例：FC動画"></div><div class="field"><label>親カテゴリ（空欄なら最上位）</label><select name="parent_id"><option value="">最上位カテゴリ</option>${categoryOptions(editingCategory?.parent_id||"")}</select></div><div class="inline-actions"><button class="btn" type="submit">${editingCategory?"変更を保存":"追加する"}</button><button class="btn secondary" type="button" id="cancel-category">クリア</button></div><div id="category-message"></div></form></section>
  <section class="panel"><h2>登録した動画（${videos.length}件）</h2><div class="admin-video-tools"><input id="admin-video-search" type="search" value="${esc(adminVideoQuery)}" placeholder="タイトル・出演者・カテゴリ・備考で検索"><span class="admin-video-count" id="admin-video-count"></span></div><div id="admin-video-list"></div></section>
  <section class="panel"><h2>カテゴリ構成</h2>${renderAdminCategories(null)}</section></div>`;
  renderAdminVideoList();
  document.querySelector("#admin-video-search").addEventListener("input",e=>{adminVideoQuery=e.target.value;adminVideoPage=1;renderAdminVideoList()});
  document.querySelector("#logout").onclick=async()=>{await sb.auth.signOut();currentUser=null;editingVideo=null;editingCategory=null;location.hash="#/admin";renderAdmin()};
  document.querySelector("#add-video").onclick=()=>{editingVideo=null;videoDraft=null;renderAdmin();document.querySelector("#video-editor").scrollIntoView({behavior:"smooth"})};
  document.querySelector("#cancel-video").onclick=()=>{editingVideo=null;videoDraft=null;renderAdmin()};
  const copyAsNew=document.querySelector("#copy-as-new");
  if(copyAsNew)copyAsNew.onclick=()=>{if(!editingVideo)return;videoDraft={...editingVideo,performers:[...(editingVideo.performers||[])],other_performers:null,memo:""};editingVideo=null;renderAdmin();document.querySelector("#video-editor").scrollIntoView({behavior:"smooth"})};
  document.querySelector("#add-category").onclick=()=>{editingCategory=null;renderAdmin();document.querySelector("#category-editor").scrollIntoView({behavior:"smooth"})};
  document.querySelector("#cancel-category").onclick=()=>{editingCategory=null;renderAdmin()};
  document.querySelector("#video-form").onsubmit=saveVideo;
  document.querySelectorAll(".detail-table-form").forEach(form=>form.addEventListener("submit",e=>{
    e.preventDefault();saveDetailTableForm(form,form.dataset.detailTableId||null);
  }));
  document.querySelectorAll("[data-delete-detail-table]").forEach(button=>button.onclick=async()=>{
    if(!confirm("この表を削除しますか？"))return;
    const {error}=await sb.from("video_detail_tables").delete().eq("id",button.dataset.deleteDetailTable);
    if(error){alert("表を削除できませんでした："+error.message);return;}
    await refresh();renderAdmin();
  });
  const otherField=document.querySelector("#other-performer-field");
  const otherInput=document.querySelector("#other-performer-input");
  const otherValue=document.querySelector("#other-performers-value");
  const otherTags=document.querySelector("#other-performer-tags");
  let customNames=splitOtherPerformers(otherValue.value);
  const renderOtherTags=()=>{otherValue.value=customNames.join("\n");otherTags.innerHTML=customNames.map((name,i)=>`<span class="other-name-tag">${esc(name)}<button type="button" data-remove-other="${i}" aria-label="${esc(name)}を削除">×</button></span>`).join("");otherTags.querySelectorAll("[data-remove-other]").forEach(b=>b.onclick=()=>{customNames.splice(Number(b.dataset.removeOther),1);renderOtherTags()})};
  renderOtherTags();
  document.querySelector("#show-other-performer").onclick=()=>{otherField.classList.toggle("hidden");if(!otherField.classList.contains("hidden"))otherInput.focus()};
  const addOther=()=>{const name=otherInput.value.trim();if(!name)return;if(!customNames.includes(name)&&!performers.includes(name))customNames.push(name);otherInput.value="";renderOtherTags()};
  document.querySelector("#add-other-performer").onclick=addOther;
  otherInput.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();addOther()}});
  document.querySelector("#category-form").onsubmit=saveCategory;
  document.querySelectorAll("[data-edit-category]").forEach(b=>b.onclick=()=>{editingCategory=categories.find(c=>c.id===b.dataset.editCategory);renderAdmin();document.querySelector("#category-editor").scrollIntoView({behavior:"smooth"})});
  document.querySelectorAll("[data-move-category]").forEach(b=>b.onclick=()=>moveCategory(b.dataset.moveCategory, Number(b.dataset.direction)));
  document.querySelectorAll("[data-delete-category]").forEach(b=>b.onclick=async()=>{const id=b.dataset.deleteCategory;if(countVideos(id)||childrenOf(id).length){alert("動画またはサブカテゴリがあるカテゴリは削除できません。先に中身を移動・削除してください。");return;}if(confirm("このカテゴリを削除しますか？")){const {error}=await sb.from("categories").delete().eq("id",id);if(error)alert(error.message);else{await refresh();renderAdmin()}}});
}
function renderAdminCategories(parent,depth=0){
  const rows=childrenOf(parent);if(!rows.length)return depth===0?`<div class="empty">カテゴリはまだありません。</div>`:"";
  return rows.map((c,index)=>`<div class="admin-category" style="margin-left:${depth*16}px"><div class="row"><div><strong>${"　".repeat(depth)}▱ ${esc(c.name)}</strong><br><small>${countVideos(c.id)}件の動画 · ${childrenOf(c.id).length}件の下位カテゴリ</small></div><div class="inline-actions reorder-actions"><button class="btn secondary small reorder-btn" data-move-category="${c.id}" data-direction="-1" ${index===0?"disabled":""} aria-label="${esc(c.name)}を上へ">↑</button><button class="btn secondary small reorder-btn" data-move-category="${c.id}" data-direction="1" ${index===rows.length-1?"disabled":""} aria-label="${esc(c.name)}を下へ">↓</button><button class="btn secondary small" data-edit-category="${c.id}">編集</button><button class="btn danger small" data-delete-category="${c.id}">削除</button></div></div></div>${renderAdminCategories(c.id,depth+1)}`).join("");
}
async function moveCategory(id,direction){
  const current=categories.find(c=>c.id===id);
  if(!current)return;
  const siblings=childrenOf(current.parent_id);
  const from=siblings.findIndex(c=>c.id===id);
  const to=from+direction;
  if(from<0||to<0||to>=siblings.length)return;
  [siblings[from],siblings[to]]=[siblings[to],siblings[from]];
  const updates=siblings.map((category,index)=>sb.from("categories").update({sort_order:index}).eq("id",category.id));
  const results=await Promise.all(updates);
  const failed=results.find(result=>result.error);
  if(failed){alert("並べ替えを保存できませんでした："+failed.error.message);await refresh();renderAdmin();return;}
  await refresh();
  renderAdmin();
}
async function saveVideo(e){
  e.preventDefault();const f=new FormData(e.currentTarget);
  const wasCopy=!!videoDraft&&!editingVideo;
  const row={title:f.get("title").trim(),title_kana:f.get("title_kana").trim()||null,category_id:f.get("category_id"),date:f.get("date")||null,memo:f.get("memo").trim(),quality:f.get("quality")||null,performers:f.getAll("performers"),other_performers:(f.get("other_performers")||"").trim()||null};
  const result=editingVideo
    ? await sb.from("videos").update(row).eq("id",editingVideo.id).select().single()
    : await sb.from("videos").insert(row).select().single();
  const {data,error}=result;
  const msg=document.querySelector("#video-message");
  if(error){msg.className="error";msg.textContent=error.message;return;}
  await refresh();
  editingVideo=null;
  // 複製登録後は内容と日付を残し、備考だけ空欄にして次回分を続けて登録できるようにする
  videoDraft=wasCopy?{...data,other_performers:null,memo:""}:null;
  adminVideoPage=1;
  renderAdmin();
  const notice=document.createElement("p");notice.className="success";notice.textContent=wasCopy?"登録を追加しました。次回分も続けて登録できます。":"変更を保存しました。";
  document.querySelector("#video-form")?.appendChild(notice);
}
async function saveCategory(e){
  e.preventDefault();const f=new FormData(e.currentTarget);const name=f.get("name").trim();const parent=f.get("parent_id")||null;
  if(editingCategory && (parent===editingCategory.id || descendants(editingCategory.id).some(x=>x.id===parent))){document.querySelector("#category-message").className="error";document.querySelector("#category-message").textContent="自分自身または自分の下位カテゴリは親に指定できません。";return;}
  const changedParent=editingCategory && (editingCategory.parent_id || null)!==parent;
  const siblingRows=childrenOf(parent).filter(c=>!editingCategory || c.id!==editingCategory.id);
  const row={name,parent_id:parent};
  if(!editingCategory || changedParent) row.sort_order=siblingRows.length;
  const query=editingCategory?sb.from("categories").update(row).eq("id",editingCategory.id):sb.from("categories").insert(row);
  const {error}=await query;
  if(error){const msg=document.querySelector("#category-message");msg.className="error";msg.textContent=error.message;return;}
  editingCategory=null;await refresh();renderAdmin();
}
async function refresh(){await loadData();currentUser=(await sb.auth.getUser()).data.user}
async function route(){
  try{await refresh();const p=path();if(p[0]==="admin"){editingVideo=null;videoDraft=null;editingCategory=null;adminVideoQuery="";adminVideoPage=1;renderAdmin()}else if(p[0]==="category"&&p[1])renderCategory(p[1]);else renderHome()}
  catch(e){app.innerHTML=`<div class="panel"><h2>接続設定を確認してください</h2><p class="error">${esc(e.message)}</p><p style="font-size:12px;color:#777">config.js と Supabase のテーブル・公開設定を確認してください。詳しくは同梱の README を参照してください。</p></div>`}
}
sb.auth.onAuthStateChange((_event,session)=>{currentUser=session?.user||null});
window.addEventListener("hashchange",route);
route();

// UI update build: compact video rows, clickable breadcrumbs, and top navigation.
