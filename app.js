import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_ANON_KEY, ADMIN_EMAIL } from "./config.js";

const app = document.querySelector("#app");
const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
let currentUser = null;
let categories = [];
let videos = [];
let editingVideo = null;
let editingCategory = null;

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const dateLabel = d => d ? new Date(d+"T00:00:00").toLocaleDateString("ja-JP") : "";
const isAdmin = () => currentUser && currentUser.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase();
const path = () => location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
const setNav = admin => {
  document.querySelector("#nav-home").classList.toggle("active", !admin);
  document.querySelector("#nav-admin").classList.toggle("active", admin);
};
async function loadData(){
  const [c,v] = await Promise.all([
    sb.from("categories").select("*").order("sort_order").order("name"),
    sb.from("videos").select("*").order("date",{ascending:false}).order("created_at",{ascending:false})
  ]);
  if(c.error || v.error) throw new Error(c.error?.message || v.error?.message);
  categories=c.data||[]; videos=v.data||[];
}
function childrenOf(parent){return categories.filter(c => c.parent_id === (parent || null));}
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
function renderVideos(list){
  if(!list.length)return `<div class="empty">該当する動画はまだ登録されていません。</div>`;
  return `<div class="video-list">${list.map(v=>`<article class="video-row"><div><div class="video-title">${esc(v.title)}</div><div class="video-sub">${v.date?`<span>${dateLabel(v.date)}</span>`:""}<span>${esc(categoryPath(v.category_id))}</span></div>${v.memo?`<div class="memo">${esc(v.memo)}</div>`:""}</div>${v.quality?`<span class="quality">${esc(v.quality)}</span>`:""}</article>`).join("")}</div>`;
}
function renderHome(){
  setNav(false);
  app.innerHTML=`<section class="hero"><div><div class="eyebrow">PERSONAL VIDEO COLLECTION</div><h1>SixTONES</h1><p>動画所持リスト</p></div><div class="count">${videos.length} VIDEOS</div></section>
  <div class="search-wrap"><input id="search" type="search" placeholder="動画タイトル・備考・カテゴリで検索"></div>
  <div id="home-results"><p class="section-label">CATEGORIES</p>${renderCategoryCards(null)}</div>`;
  document.querySelector("#search").addEventListener("input",e=>{
    const q=e.target.value.trim().toLowerCase();
    const target=document.querySelector("#home-results");
    if(!q){target.innerHTML=`<p class="section-label">CATEGORIES</p>${renderCategoryCards(null)}`;return;}
    const found=videos.filter(v=>[v.title,v.memo,v.quality,categoryPath(v.category_id)].join(" ").toLowerCase().includes(q));
    target.innerHTML=`<p class="section-label">SEARCH RESULTS · ${found.length}</p>${renderVideos(found)}`;
  });
}
function renderCategory(id){
  setNav(false);
  const c=categories.find(x=>x.id===id);
  if(!c){renderHome();return;}
  const chain=crumbs(id);
  const sub=renderCategoryCards(id);
  const own=videos.filter(v=>v.category_id===id);
  app.innerHTML=`<a class="back-link" href="${c.parent_id?`#/category/${c.parent_id}`:"#/"}">← 戻る</a>
    <div class="hero"><div><div class="crumbs"><a href="#/">SixTONES</a>${chain.map(x=>`<span> / </span><span>${esc(x.name)}</span>`).join("")}</div><div class="eyebrow">CATEGORY</div><h1>${esc(c.name)}</h1></div><div class="count">${countVideos(id)} VIDEOS</div></div>
    ${childrenOf(id).length?`<p class="section-label">SUBCATEGORIES</p>${sub}`:""}
    ${own.length?`<p class="section-label" style="margin-top:32px">VIDEOS · ${own.length}</p>${renderVideos(own)}`:""}
    ${!childrenOf(id).length&&!own.length?`<div class="empty">このカテゴリにはまだ登録がありません。</div>`:""}`;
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
  app.innerHTML=`<div class="admin-shell"><div class="hero"><div><div class="eyebrow">PRIVATE MANAGEMENT</div><h1 style="font-size:38px">管理画面</h1><p>${esc(currentUser.email)} でログイン中</p></div><button class="btn secondary small" id="logout">ログアウト</button></div>
  <div class="notice">ここで追加・編集した内容は公開リストに反映されます。動画ファイル自体は登録せず、所持情報のみを管理します。</div>
  <div class="toolbar"><strong>動画管理</strong><button class="btn" id="add-video">＋ 動画を追加</button></div>
  <section class="panel" id="video-editor"><h2>${editingVideo?"動画を編集":"動画を登録"}</h2><form id="video-form">
    <div class="field"><label>動画タイトル *</label><input name="title" required value="${esc(editingVideo?.title||"")}" placeholder="例：メンバーからのメッセージ"></div>
    <div class="form-grid"><div class="field"><label>カテゴリ *</label><select name="category_id" required><option value="">カテゴリを選択</option>${categoryOptions(editingVideo?.category_id||"")}</select></div><div class="field"><label>投稿日・公開日</label><input name="date" type="date" value="${esc(editingVideo?.date||"")}"></div></div>
    <div class="form-grid"><div class="field"><label>画質</label><select name="quality"><option value="">未設定</option>${["1080p","720p","480p","360p","音声のみ","その他"].map(x=>`<option ${editingVideo?.quality===x?"selected":""}>${x}</option>`).join("")}</select></div><div class="field"><label>備考</label><input name="memo" value="${esc(editingVideo?.memo||"")}" placeholder="必要に応じて入力"></div></div>
    <div class="inline-actions"><button class="btn" type="submit">${editingVideo?"変更を保存":"登録する"}</button><button class="btn secondary" type="button" id="cancel-video">クリア</button></div><div id="video-message"></div>
  </form></section>
  <div class="toolbar"><strong>カテゴリ管理</strong><button class="btn" id="add-category">＋ カテゴリを追加</button></div>
  <section class="panel" id="category-editor"><h2>${editingCategory?"カテゴリを編集":"カテゴリを追加"}</h2><form id="category-form"><div class="field"><label>カテゴリ名 *</label><input name="name" required value="${esc(editingCategory?.name||"")}" placeholder="例：FC動画"></div><div class="field"><label>親カテゴリ（空欄なら最上位）</label><select name="parent_id"><option value="">最上位カテゴリ</option>${categoryOptions(editingCategory?.parent_id||"")}</select></div><div class="inline-actions"><button class="btn" type="submit">${editingCategory?"変更を保存":"追加する"}</button><button class="btn secondary" type="button" id="cancel-category">クリア</button></div><div id="category-message"></div></form></section>
  <section class="panel"><h2>登録済み動画（${videos.length}件）</h2>${videos.length?videos.map(v=>`<div class="admin-category"><div class="row"><div><strong>${esc(v.title)}</strong><br><small>${esc(categoryPath(v.category_id))} ${v.date?" · "+dateLabel(v.date):""} ${v.quality?" · "+esc(v.quality):""}</small></div><div class="inline-actions"><button class="btn secondary small" data-edit-video="${v.id}">編集</button><button class="btn danger small" data-delete-video="${v.id}">削除</button></div></div></div>`).join(""):`<div class="empty">動画はまだ登録されていません。</div>`}</section>
  <section class="panel"><h2>カテゴリ構成</h2>${renderAdminCategories(null)}</section></div>`;
  document.querySelector("#logout").onclick=async()=>{await sb.auth.signOut();currentUser=null;editingVideo=null;editingCategory=null;location.hash="#/admin";renderAdmin()};
  document.querySelector("#add-video").onclick=()=>{editingVideo=null;renderAdmin();document.querySelector("#video-editor").scrollIntoView({behavior:"smooth"})};
  document.querySelector("#cancel-video").onclick=()=>{editingVideo=null;renderAdmin()};
  document.querySelector("#add-category").onclick=()=>{editingCategory=null;renderAdmin();document.querySelector("#category-editor").scrollIntoView({behavior:"smooth"})};
  document.querySelector("#cancel-category").onclick=()=>{editingCategory=null;renderAdmin()};
  document.querySelector("#video-form").onsubmit=saveVideo;
  document.querySelector("#category-form").onsubmit=saveCategory;
  document.querySelectorAll("[data-edit-video]").forEach(b=>b.onclick=()=>{editingVideo=videos.find(v=>v.id===b.dataset.editVideo);renderAdmin();document.querySelector("#video-editor").scrollIntoView({behavior:"smooth"})});
  document.querySelectorAll("[data-delete-video]").forEach(b=>b.onclick=async()=>{if(confirm("この動画を削除しますか？")){const {error}=await sb.from("videos").delete().eq("id",b.dataset.deleteVideo);if(error)alert(error.message);else{await refresh();renderAdmin()}}});
  document.querySelectorAll("[data-edit-category]").forEach(b=>b.onclick=()=>{editingCategory=categories.find(c=>c.id===b.dataset.editCategory);renderAdmin();document.querySelector("#category-editor").scrollIntoView({behavior:"smooth"})});
  document.querySelectorAll("[data-delete-category]").forEach(b=>b.onclick=async()=>{const id=b.dataset.deleteCategory;if(countVideos(id)||childrenOf(id).length){alert("動画またはサブカテゴリがあるカテゴリは削除できません。先に中身を移動・削除してください。");return;}if(confirm("このカテゴリを削除しますか？")){const {error}=await sb.from("categories").delete().eq("id",id);if(error)alert(error.message);else{await refresh();renderAdmin()}}});
}
function renderAdminCategories(parent,depth=0){
  const rows=childrenOf(parent);if(!rows.length)return depth===0?`<div class="empty">カテゴリはまだありません。</div>`:"";
  return rows.map(c=>`<div class="admin-category" style="margin-left:${depth*16}px"><div class="row"><div><strong>${"　".repeat(depth)}▱ ${esc(c.name)}</strong><br><small>${countVideos(c.id)}件の動画 · ${childrenOf(c.id).length}件の下位カテゴリ</small></div><div class="inline-actions"><button class="btn secondary small" data-edit-category="${c.id}">編集</button><button class="btn danger small" data-delete-category="${c.id}">削除</button></div></div></div>${renderAdminCategories(c.id,depth+1)}`).join("");
}
async function saveVideo(e){
  e.preventDefault();const f=new FormData(e.currentTarget);
  const row={title:f.get("title").trim(),category_id:f.get("category_id"),date:f.get("date")||null,memo:f.get("memo").trim(),quality:f.get("quality")||null};
  const query=editingVideo?sb.from("videos").update(row).eq("id",editingVideo.id):sb.from("videos").insert(row);
  const {error}=await query;
  const msg=document.querySelector("#video-message");
  if(error){msg.className="error";msg.textContent=error.message;return;}
  editingVideo=null;await refresh();renderAdmin();
}
async function saveCategory(e){
  e.preventDefault();const f=new FormData(e.currentTarget);const name=f.get("name").trim();const parent=f.get("parent_id")||null;
  if(editingCategory && (parent===editingCategory.id || descendants(editingCategory.id).some(x=>x.id===parent))){document.querySelector("#category-message").className="error";document.querySelector("#category-message").textContent="自分自身または自分の下位カテゴリは親に指定できません。";return;}
  const row={name,parent_id:parent};
  const query=editingCategory?sb.from("categories").update(row).eq("id",editingCategory.id):sb.from("categories").insert(row);
  const {error}=await query;
  if(error){const msg=document.querySelector("#category-message");msg.className="error";msg.textContent=error.message;return;}
  editingCategory=null;await refresh();renderAdmin();
}
async function refresh(){await loadData();currentUser=(await sb.auth.getUser()).data.user}
async function route(){
  try{await refresh();const p=path();if(p[0]==="admin"){editingVideo=null;editingCategory=null;renderAdmin()}else if(p[0]==="category"&&p[1])renderCategory(p[1]);else renderHome()}
  catch(e){app.innerHTML=`<div class="panel"><h2>接続設定を確認してください</h2><p class="error">${esc(e.message)}</p><p style="font-size:12px;color:#777">config.js と Supabase のテーブル・公開設定を確認してください。詳しくは同梱の README を参照してください。</p></div>`}
}
sb.auth.onAuthStateChange((_event,session)=>{currentUser=session?.user||null});
window.addEventListener("hashchange",route);
route();
