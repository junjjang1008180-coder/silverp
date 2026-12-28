import {defineConfig} from 'vite'
export default defineConfig(({mode})=>({
 base:mode==='pages'?'/silverp/':'/',
 publicDir:'frontend/public',
 define:{'process.env.NEXT_PUBLIC_PHONE_DEMO':'"yes"','process.env.NEXT_PUBLIC_ROUTING_CONTACT':'""','process.env.NEXT_PUBLIC_PAGES':JSON.stringify(mode==='pages'?'yes':'no')},
 esbuild:{jsx:'automatic'},resolve:{dedupe:['react','react-dom']},
 build:{target:'safari16',assetsInlineLimit:4096}
}))
