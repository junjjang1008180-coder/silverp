import {defineConfig} from 'vite'
export default defineConfig({
 publicDir:'frontend/public',
 define:{'process.env.NEXT_PUBLIC_PHONE_DEMO':'"yes"','process.env.NEXT_PUBLIC_ROUTING_CONTACT':'""'},
 esbuild:{jsx:'automatic'},resolve:{dedupe:['react','react-dom']},
 build:{target:'safari16',assetsInlineLimit:4096}
})
