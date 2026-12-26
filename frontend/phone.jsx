import {createRoot} from 'react-dom/client'
import 'pretendard/dist/web/static/pretendard-subset.css'
import './app/style.css'
import Home from './app/page'
import './phone.css'
createRoot(document.getElementById('root')).render(<Home/>)
