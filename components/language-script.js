import { STORAGE_KEY } from '@/lib/i18n';

// Runs before the first paint: hides the page for a moment when another language has to load, so English does not flash.
export const LANGUAGE_SCRIPT = `try{var l=localStorage.getItem('${STORAGE_KEY}');if(l&&l!=='en'){var d=document.documentElement;d.lang=l;d.dataset.wait='1';setTimeout(function(){delete d.dataset.wait},3000)}}catch(e){}`;
