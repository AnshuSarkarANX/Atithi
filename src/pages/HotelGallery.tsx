import { useMemo, useRef, useState } from 'react'
import Lightbox from 'yet-another-react-lightbox'
import Thumbnails from 'yet-another-react-lightbox/plugins/thumbnails'
import type { Hotel } from '@/api/selection'
import 'yet-another-react-lightbox/styles.css'
import 'yet-another-react-lightbox/plugins/thumbnails.css'

export function HotelGallery({hotel}:{hotel:Hotel}) {
  const [index,setIndex]=useState<number|null>(null)
  const [slideIndex,setSlideIndex]=useState(0)
  const trigger=useRef<HTMLButtonElement|null>(null)
  const photos=useMemo(()=>[
    ...(hotel.cover?[{src:hotel.cover,alt:hotel.name}]:[]),
    ...hotel.types.flatMap(type=>type.photos.map(src=>({src,alt:type.name}))),
  ].filter((photo,i,all)=>all.findIndex(item=>item.src===photo.src)===i),[hotel.cover,hotel.name,hotel.types])
  const total=photos.length
  if(!total)return null
  const shown=photos.slice(0,6)
  return <>
    <div className={'hotel-gallery gallery-'+Math.min(total,6)} aria-label="Hotel photos">
      {shown.map((photo,i)=><button type="button" className="gallery-tile" key={photo.src}
        aria-label={i===shown.length-1&&total>6?'View all '+total+' photos':'Open photo '+(i+1)+' of '+total}
        onClick={e=>{trigger.current=e.currentTarget;setSlideIndex(i);setIndex(i)}}>
        <img src={photo.src} alt={photo.alt} loading={i===0?'eager':'lazy'} fetchPriority={i===0?'high':'auto'} decoding="async"/>
        {i===shown.length-1&&total>6&&<span className="gallery-more">+{total-6} photos</span>}
        {i===0&&total>1&&<span className="gallery-mobile-more">+{total-1} photos</span>}
      </button>)}
    </div>
    <Lightbox open={index!==null} close={()=>setIndex(null)} index={slideIndex}
      slides={photos} plugins={[Thumbnails]} controller={{aria:true,closeOnBackdropClick:true}}
      thumbnails={{width:80,height:54,imageFit:'cover',gap:8}}
      carousel={{imageFit:'contain',preload:1}}
      on={{view:({index:current})=>setSlideIndex(current),exited:()=>trigger.current?.focus()}}/>
  </>
}
