import './styles/main.css';
import { App } from './app/App';
import { installErrorSink } from './core/log';

installErrorSink();

/**
 * GitHub Pages 部署在子路径（/<repo>/）时，代码里写死的 '/content/...'、'/assets/...'
 * 会请求到域名根而 404。这里在应用启动前统一给「静态资源绝对路径」补上部署根。
 * 后端接口（/api、/go 等）不受影响。
 */
{
  const BASE = (((import.meta as any).env?.BASE_URL as string) ?? '/').replace(/\/$/, '');
  const PREFIXED = /^\/(assets|models|content|env|tiles)\//;
  if (BASE) {
    const orig = window.fetch.bind(window);
    window.fetch = ((input: any, init?: any) => {
      if (typeof input === 'string' && PREFIXED.test(input)) return orig(BASE + input, init);
      return orig(input, init);
    }) as typeof window.fetch;
  }
}

const app = new App(document.getElementById('gl') as HTMLCanvasElement, document.getElementById('ui') as HTMLElement);
app.boot().catch((e) => console.error('[gzl1] boot failed', e));
// handy for debugging in the console
(window as any).gzl1 = app;
