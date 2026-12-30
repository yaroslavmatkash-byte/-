(() => {
  const feed = document.getElementById('gramFeed');
  const toast = document.getElementById('gramToast');
  const count = document.getElementById('postCount');
  const lightbox = document.getElementById('gramLightbox');
  const largeImage = document.getElementById('gramLargeImage');
  const avatar = 'assets/аватарка кринж.png';
  const legacy = [
    ['avatar','assets/аватарка кринж.png','Аватарка канала','Знакомство с Майкстом.'],
    ['preview-1','assets/preview-1.webp','Превью №1','Один из моментов канала.'],
    ['preview-2','assets/preview-2.webp','Превью №2','Ещё один момент из игр.'],
    ['preview-3','assets/preview-3.webp','Превью №3','Из архива Майкста.'],
    ['preview-4','assets/preview-4.webp','Превью №4','Кадры с канала.'],
    ['preview-5','assets/preview-5.webp','Превью №5','Ещё немного игрового хаоса.'],
    ['preview-6','assets/preview-6.webp','Превью №6','Из коллекции Майкста.'],
    ['preview-7','assets/preview-7.webp','Превью №7','Ещё одна публикация.']
  ];
  const visitorId = (() => {
    try {
      let id = localStorage.getItem('maixtogram_visitor');
      if (!id) { id = crypto.randomUUID(); localStorage.setItem('maixtogram_visitor', id); }
      return id;
    } catch { return crypto.randomUUID(); }
  })();
  let posts = [];
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const dateText = value => {
    if (!value) return '';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('ru-RU',{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'});
  };
  function showToast(message) { toast.textContent = message || ''; }
  async function getJSON(url, options) {
    const response = await fetch(url, {cache:'no-store', ...options});
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Ошибка ${response.status}`);
    return data;
  }
  function render() {
    feed.replaceChildren();
    if (!posts.length) {
      feed.innerHTML = '<div class="gram-empty"><strong>Пока здесь тихо 👀</strong>Новые публикации Майкста скоро появятся в этой ленте.</div>';
      count.textContent = '0 публикаций';
      return;
    }
    count.textContent = `${posts.length} публикаций`;
    posts.forEach(post => feed.append(createPost(post)));
  }
  function createPost(post) {
    const article = document.createElement('article');
    article.className = 'gram-post';
    article.dataset.postId = post.id;
    const head = document.createElement('div'); head.className = 'gram-post-head';
    const avatarImg = document.createElement('img'); avatarImg.className = 'gram-mini-avatar'; avatarImg.src = avatar; avatarImg.alt = '';
    const author = document.createElement('div'); author.innerHTML = `<div class="gram-author">МАЙКСТ <span aria-label="Официальный аккаунт">✦</span></div><div class="gram-date">${esc(dateText(post.createdAt))}</div>`;
    head.append(avatarImg, author); article.append(head);
    if (post.caption) { const caption = document.createElement('div'); caption.className = 'gram-post-caption'; caption.textContent = post.caption; article.append(caption); }
    const photos = Array.isArray(post.photos) ? post.photos.filter(p => p && p.src) : [];
    if (photos.length) {
      const media = document.createElement('div'); media.className = 'gram-media';
      const img = document.createElement('img'); img.src = photos[0].src; img.alt = 'Публикация Майкста'; img.loading = 'lazy';
      img.addEventListener('click', () => openLightbox(img.src)); media.append(img);
      if (photos.length > 1) {
        let current = 0;
        const nav = document.createElement('div'); nav.className = 'gram-media-nav';
        const prev = document.createElement('button'); prev.type = 'button'; prev.textContent = '‹'; prev.setAttribute('aria-label','Предыдущее фото');
        const next = document.createElement('button'); next.type = 'button'; next.textContent = '›'; next.setAttribute('aria-label','Следующее фото');
        const dots = document.createElement('div'); dots.className = 'gram-dots';
        const dotEls = photos.map((_,i) => { const dot=document.createElement('span'); dot.className='gram-dot'+(i===0?' active':''); dots.append(dot); return dot; });
        const update = () => { img.src=photos[current].src; dotEls.forEach((d,i)=>d.classList.toggle('active',i===current)); };
        prev.addEventListener('click',()=>{current=(current-1+photos.length)%photos.length;update();});
        next.addEventListener('click',()=>{current=(current+1)%photos.length;update();});
        nav.append(prev,next); media.append(nav); article.append(media,dots);
      } else article.append(media);
    }
    const actions = document.createElement('div'); actions.className='gram-actions';
    const like = document.createElement('button'); like.type='button'; like.className='gram-action'; like.innerHTML='♡ <span>Нравится</span> <b>0</b>';
    const commentsToggle = document.createElement('button'); commentsToggle.type='button'; commentsToggle.className='gram-action'; commentsToggle.innerHTML='▢ <span>Комментарии</span>';
    actions.append(like,commentsToggle); article.append(actions);
    const comments = document.createElement('section'); comments.className='gram-comments'; comments.hidden=true;
    const commentList = document.createElement('div'); commentList.className='gram-comment-list';
    const form = document.createElement('form'); form.className='gram-comment-form';
    const nickname = document.createElement('input'); nickname.name='nickname'; nickname.maxLength=24; nickname.placeholder='Твоё имя'; nickname.required=true;
    const message = document.createElement('input'); message.name='message'; message.maxLength=500; message.placeholder='Написать комментарий...'; message.required=true;
    const send = document.createElement('button'); send.type='submit'; send.textContent='Отправить';
    form.append(nickname,message,send); comments.append(commentList,form); article.append(comments);
    async function loadComments() {
      if (!post.id || !/^[a-f0-9-]{36}$/i.test(post.id)) { commentList.textContent='Комментарии появятся у новых публикаций.'; return; }
      try {
        const data=await getJSON(`/api/gram/post-comments?postId=${encodeURIComponent(post.id)}`);
        commentList.replaceChildren();
        if (!data.comments?.length) { const empty=document.createElement('div'); empty.className='gram-comment'; empty.textContent='Пока нет комментариев. Будь первым!'; commentList.append(empty); }
        (data.comments||[]).forEach(c=>{const row=document.createElement('div');row.className='gram-comment';const strong=document.createElement('strong');strong.textContent=c.nickname;row.append(strong,document.createTextNode(c.message));commentList.append(row);});
      } catch { commentList.textContent='Не удалось загрузить комментарии.'; }
    }
    commentsToggle.addEventListener('click',()=>{comments.hidden=!comments.hidden;if(!comments.hidden)loadComments();});
    form.addEventListener('submit',async e=>{e.preventDefault();if(!post.id||!/^[a-f0-9-]{36}$/i.test(post.id)){showToast('Комментарии доступны у новых публикаций.');return;}send.disabled=true;try{await getJSON('/api/gram/post-comments',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({postId:post.id,nickname:nickname.value,message:message.value})});message.value='';showToast('Комментарий опубликован!');await loadComments();}catch(err){showToast(err.message);}finally{send.disabled=false;}});
    if (post.id && /^[a-f0-9-]{36}$/i.test(post.id)) {
      getJSON(`/api/gram/post-reactions?postId=${encodeURIComponent(post.id)}&visitorId=${encodeURIComponent(visitorId)}`).then(data=>{like.querySelector('b').textContent=data.likes||0;if(data.mine)like.classList.add('liked');}).catch(()=>{});
      like.addEventListener('click',async()=>{like.disabled=true;try{const data=await getJSON('/api/gram/post-reactions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({postId:post.id,visitorId})});like.querySelector('b').textContent=data.likes||0;like.classList.toggle('liked',!!data.mine);}catch(err){showToast(err.message);}finally{like.disabled=false;}});
    } else { like.disabled=true; like.title='Реакции будут доступны для новых публикаций'; }
    return article;
  }
  function openLightbox(src){largeImage.src=src;lightbox.classList.add('open');lightbox.setAttribute('aria-hidden','false');}
  function closeLightbox(){lightbox.classList.remove('open');lightbox.setAttribute('aria-hidden','true');largeImage.src='';}
  document.getElementById('gramClose').addEventListener('click',closeLightbox);
  lightbox.addEventListener('click',e=>{if(e.target===lightbox)closeLightbox();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')closeLightbox();});
  async function loadFeed(){
    try {
      const [postData, photoData]=await Promise.all([getJSON('/api/gram/posts'),getJSON('/api/gram/photos')]);
      posts=postData.posts||[];
      const used=new Set(posts.flatMap(p=>p.photoIds||[]));
      const uploadedExtras=(photoData.photos||[]).filter(p=>!used.has(p.id)).map(p=>({id:'photo-'+p.id,caption:[p.title,p.description].filter(Boolean).join('\n'),createdAt:p.createdAt,photos:[p]}));
      const legacyExtras=legacy.filter(([id])=>!used.has(id)).map(([id,src,title,description])=>({id:'legacy-'+id,caption:`${title}\n${description}`,photos:[{src}]}));
      posts=[...posts,...uploadedExtras,...legacyExtras];
      posts.sort((a,b)=>new Date(b.createdAt||0)-new Date(a.createdAt||0));
      render();
    } catch(error) {
      console.error('Ошибка загрузки Майкстограма:',error);
      posts=legacy.map(([id,src,title,description])=>({id,caption:`${title}\n${description}`,photos:[{src}]}));
      render(); showToast('Не удалось подключиться к серверу. Показаны сохранённые фотографии.');
    }
  }
  loadFeed();
})();
