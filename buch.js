const $ = s => document.querySelector(s)
const book = $('#book'), contents = $('#contents'), zoom = $('#zoom')
const mobile = matchMedia('(max-width:740px)')
let index = -1, turning = false
const last = geschichte.length*2-1

// Use the same versioned URLs as the pages, starting with the first spread.
const illustrations=geschichte.map((chapter,i)=>chapter.src.map(src=>{
  const image=new Image()
  image.fetchPriority=i===0?'high':'low'
  image.src=src
  return image
}))

async function prepareImages(i){
  const images=illustrations[Math.floor(i/2)]
  let timeout
  // Keep navigation usable even if an image server stalls.
  await Promise.race([
    Promise.allSettled(images.map(image=>image.decode())),
    new Promise(resolve=>{timeout=setTimeout(resolve,2000)})
  ])
  clearTimeout(timeout)
}

const coverButton=document.createElement('button')
coverButton.className='cover'
coverButton.setAttribute('aria-label','Buch öffnen – Das Geheimnis des Weihnachtssterns')
coverButton.onclick=()=>turn(1)

function page(i){
  if(i===-1)return coverButton
  const chapter = geschichte[Math.floor(i/2)]
  const el = document.createElement('section')
  if(i%2){
    el.className='page art'
    el.innerHTML = '<div class="pictures '+(chapter.src.length===2?'pair':'')+'">'+
      chapter.src.map(src=>'<img draggable="false" alt="'+chapter.bild+'" src="'+src+'">').join('')+
      '</div><button aria-label="Bild vergrößern"><svg viewBox="0 0 24 24"><circle cx="10" cy="10" r="6.5"/><path d="M15 15L21 21M7 10H13M10 7V13"/></svg></button>'
    el.onclick=()=>{
      zoom.querySelector('div').innerHTML=el.firstChild.innerHTML
      zoom.showModal()
      zoom.scrollTop=0
    }
  }else{
    el.className='page story'
    el.innerHTML='<div class="copy">'+chapter.text.map(t=>'<p>'+t+'</p>').join('')+'<strong>'+chapter.frage+'</strong></div>'
  }
  return el
}
// Measure all chapters together only when the book changes size.
function fit(){
  const samples=geschichte.map((_,i)=>page(i*2))
  for(const sample of samples) sample.classList.add("sample")
  book.append(...samples)
  let min=13.5
  let max=Math.max(min,parseFloat(getComputedStyle(samples[0].firstChild).fontSize))
  while(max-min>.1){
    const size=(min+max)/2
    for(const sample of samples) sample.style.fontSize=size+'px'
    if(samples.some(sample=>sample.scrollHeight>sample.clientHeight)) max=size
    else min=size
  }
  for(const sample of samples) sample.remove()
  book.style.fontSize=min+'px'
}
const shadow=document.createElement('div')
shadow.className='cover-shadow'
function draw(){
  const closed=index===-1
  book.classList.toggle('closed',closed)
  document.body.classList.toggle('title-page',closed)
  if(!closed && !mobile.matches) index-=index%2
  book.replaceChildren(page(index))
  if(!closed && !mobile.matches) book.append(page(index+1),shadow)
  $('#prev').disabled=closed
  $('#next').setAttribute('aria-label',closed?'Buch öffnen':atEnd()?'Buch schließen und zum Titel zurückkehren':'Weiter')
  Array.from($('#marks').children).forEach((b,i)=>{
    if(i===Math.floor(index/2)) b.setAttribute('aria-current','page')
    else b.removeAttribute('aria-current')
  })
  book.setAttribute('aria-label',closed?'Titelbild':geschichte[Math.floor(index/2)].titel+(mobile.matches?(index%2?', Bild':', Text'):''))
}
function atEnd(){
  return index===last-(mobile.matches?0:1)
}
async function turnCover(closing){
  const inside=book.firstElementChild
  inside.classList.add('back')
  book.append(coverButton)
  book.classList.add('opening')
  // One clock for the hinge, perspective and both faces, even on dropped frames.
  const start=performance.now()
  let elapsed=0
  while(elapsed<1){
    const eased=elapsed*elapsed*(3-2*elapsed)
    const progress=closing?1-eased:eased
    book.style.setProperty('--open',progress)
    book.classList.toggle('inside',progress>=.5)
    const now=await new Promise(requestAnimationFrame)
    elapsed=Math.min(1,Math.max(elapsed,(now-start)/850))
  }
  book.classList.remove('opening','inside')
  book.style.removeProperty('--open')
}
// A smooth displacement across one continuous page. Both edges stay fixed.
const bendMap=document.createElement('canvas')
bendMap.width=256
bendMap.height=1
const brush=bendMap.getContext('2d')
for(let x=0;x<bendMap.width;x++){
  const u=x/(bendMap.width-1)
  brush.fillStyle='rgb(128,'+Math.round(128*(1-4*u*(1-u)))+',0)'
  brush.fillRect(x,0,1,1)
}
$('#paper-bend feImage').setAttribute('href',bendMap.toDataURL())

async function turnPaper(front,back,forward,single,scrollTop){
  const sheet=document.createElement('div')
  sheet.className='sheet'
  sheet.inert=true
  book.append(sheet)
  const curve=$('#paper-bend feDisplacementMap')
  const width=book.getBoundingClientRect().width/(single?1:2)
  const start=performance.now()
  let t=0
  while(t<1 && sheet.isConnected){
    const progress=t*t*(3-2*t)
    const phase=single?(forward?progress:1-progress)/2:progress
    const returning=!single && phase>=.5
    const face=returning?back:front
    const right=single || returning!==forward
    if(sheet.firstChild!==face){
      sheet.replaceChildren(face)
      sheet.classList.toggle('left',!right)
      if(scrollTop)face.scrollTop=scrollTop
    }
    const angle=Math.min(phase,1-phase)*180
    const bend=Math.sin(phase*2*Math.PI)
    curve.setAttribute('scale',width*.04*bend)
    sheet.style.transform='rotateY('+(right?-angle:angle)+'deg) scaleX('+(1-.01*bend*bend)+')'
    t=Math.max(0,((await new Promise(requestAnimationFrame))-start)/650)
  }
}
async function turn(direction){
  if(turning || (index===-1 && direction<0))return
  const forward=direction>0
  const single=mobile.matches
  const dest=forward && atEnd() ? -1 : index===-1 ? 0 : Math.max(-1,index+direction*(single?1:2))
  const old=index
  const cover=old===-1 || dest===-1
  turning=true
  if(dest>=0 && (!single || dest%2)){
    await prepareImages(dest)
    if(single!==mobile.matches){
      turning=false
      return
    }
  }
  const scrollTop=single && forward?book.firstElementChild.scrollTop:0
  index=dest
  // On mobile the incoming page covers the current one when going back.
  if(dest!==-1 && (!single || forward))draw()
  if(!cover){
    if(single){
      await turnPaper(page(forward?old:dest),null,forward,true,scrollTop)
    }else{
      book.append(page(old+(forward?0:1)))
      await turnPaper(page(old+(forward?1:0)),page(dest+(forward?0:1)),forward,false)
    }
  }else if(!single){
    await turnCover(dest===-1)
  }else{
    const leaf=document.createElement('div')
    leaf.className='leaf'
    leaf.inert=true
    leaf.append(coverButton)
    book.append(leaf)
    await leaf.animate([{transform:'rotateY(0deg)'},{transform:'rotateY(-90deg)'}],{
      duration:850,easing:'ease-in-out',fill:'both',direction:dest===-1?'reverse':'normal'
    }).finished
  }
  turning=false
  draw()
}
geschichte.forEach((c,i)=>{
  for(const target of [contents,$('#marks')]){
    const b=document.createElement('button')
    b.textContent=target===contents?(i+1)+' · '+c.titel:'✦'
    b.title=c.titel
    b.setAttribute('aria-label',c.titel)
    b.onclick=()=>{contents.close();if(turning)return; if(index===-1 && i===0)return turn(1);index=i*2;draw()}
    target.append(b)
  }
})
$('#menu').onclick=()=>contents.showModal()
document.querySelectorAll('dialog').forEach(d=>{
  d.querySelector('button').onclick=()=>d.close()
  d.onclick=e=>{if(e.target===d)d.close()}
})
zoom.querySelector('div').onclick=e=>{if(e.target.matches('img'))zoom.close()}
$('#full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()
if(!document.fullscreenEnabled)$('#full').style.visibility='hidden'
$('#prev').onclick=()=>turn(-1)
$('#next').onclick=()=>turn(1)
document.onkeydown=e=>{
  if(document.querySelector('dialog[open]'))return
  if(e.key==='ArrowRight')turn(1)
  if(e.key==='ArrowLeft')turn(-1)
}
let start
book.ontouchstart=e=>start=e.touches.length===1?e.touches[0]:null
book.ontouchend=e=>{
  if(!start)return
  const dx=start.clientX-e.changedTouches[0].clientX
  if(Math.abs(dx)>50 && Math.abs(dx)>Math.abs(start.clientY-e.changedTouches[0].clientY))turn(Math.sign(dx))
  start=null
}
mobile.onchange=draw
new ResizeObserver(fit).observe(book)
draw()

function randomSequence(seed){
  return ()=> (seed=seed*16807%2147483647)/2147483647
}

function winter(){
  const canvas=$('canvas'), ctx=canvas.getContext('2d')
  const w=canvas.clientWidth,h=canvas.clientHeight
  canvas.width=w*2
  canvas.height=h*2
  ctx.scale(2,2)
  ctx.lineJoin='round'
  ctx.lineCap='round'
  ctx.strokeStyle='#28241f'
  ctx.fillStyle='#28241f'
  // Stable sky coordinates. Include stars just beyond the visible edge.
  const tile=420
  for(let top=0;top<h+15;top+=tile){
    for(let left=0;left<w+15;left+=tile){
      const rand=randomSequence(5+left*7919+top*104729)
      for(let i=0;i<52;i++){
        const x=left+rand()*tile,y=top+rand()*tile
        ctx.globalAlpha=.3+rand()*.5
        if(i%13===0){
          const size=6+rand()*9
          ctx.beginPath()
          for(let j=0;j<16;j++){
            const r=j%2?size*.18:j%4?size*.55:size
            ctx.lineTo(x+r*Math.cos(j*Math.PI/8),y+r*Math.sin(j*Math.PI/8))
          }
          ctx.closePath()
          ctx.stroke()
        }else ctx.fillRect(x,y,1.4,1.4)
      }
    }
  }
  function fir(x,height,seed){
    const rand=randomSequence(seed)
    ctx.save()
    ctx.translate(x,h-height+12)
    ctx.scale(height/300,height/300)
    ctx.fillStyle='#28241f'
    ctx.fillRect(-3,0,6,300)
    for(let n=10;n>=0;n--){
      const y=n*22, width=14+n*6
      ctx.beginPath()
      ctx.moveTo(0,y)
      ctx.lineTo(width,y+42)
      for(let j=width;j>=-width;j-=4)
        ctx.lineTo(j,y+41+(j%8===0?8:0)+rand()*8)
      ctx.closePath()
      ctx.fillStyle='#28241f'
      ctx.fill()
      ctx.beginPath()
      ctx.moveTo(0,y-3)
      ctx.lineTo(width,y+40)
      for(let j=width;j>-width;j-=10)
        ctx.quadraticCurveTo(j-5,y+47+rand()*6,j-10,y+35+rand()*4)
      ctx.closePath()
      ctx.fillStyle='#faf6eb'
      ctx.fill()
      ctx.stroke()
      for(let j=-width+5;j<width-4;j+=3){
        ctx.beginPath()
        ctx.moveTo(j,y+38)
        ctx.lineTo(j*.89,y+34-rand()*8*(1-Math.abs(j)/width))
        ctx.stroke()
      }
    }
    ctx.restore()
  }
  for(const side of [1,-1]){
    ctx.save()
    if(side<0){ctx.translate(w,0);ctx.scale(-1,1)}
    const forest=side>0?100:200
    const heights=randomSequence(forest)
    const extra=Math.max(0,h-document.body.clientHeight)
    const scale=Math.min(w*.36+extra,h*.55)
    ctx.globalAlpha=.42
    for(let i=0;i<8;i++)fir(i*scale*.1,scale*(.78-i*.085)*(.62+heights()*.38),forest+i+1)
    ctx.globalAlpha=1
    fir(scale*.32,scale*.54,forest+9)
    fir(scale*.06,scale*(side>0?1:.86),forest+10)
    ctx.restore()
  }
}
// Safari's large viewport can end midway through the bottom toolbar.
function sizeWinterScene(){
  const root=document.documentElement
  const phone=mobile.matches && screen.width===innerWidth && screen.height>screen.width
  if(phone){
    root.style.setProperty('--winter-height','max(100lvh, '+screen.height+'px)')
  }else{
    root.style.removeProperty('--winter-height')
  }
}
sizeWinterScene()
window.addEventListener('resize',sizeWinterScene)
new ResizeObserver(winter).observe($('canvas'))
