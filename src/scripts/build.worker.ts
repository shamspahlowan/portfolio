import { buildAll, type Order } from './build';

addEventListener('message', (e: MessageEvent<Order>) => {
  const built = buildAll(e.data);
  const buffers = new Set(Object.values(built).flatMap((part) => Object.values(part)).filter((v) => ArrayBuffer.isView(v)).map((v) => v.buffer as ArrayBuffer));
  postMessage(built, { transfer: [...buffers] }); // handed over, not copied
});
