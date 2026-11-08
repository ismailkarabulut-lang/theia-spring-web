/** Tek yerden uç adresleri — ekranda görünen her sayı buralardan gelir. */
export const UCLAR = {
  nabiz: 'http://127.0.0.1:8777',   // /pulse · /data · /topology.json
  pano: 'http://127.0.0.1:8780',    // /projects.json · /usage.json
  web: 'http://127.0.0.1:8791',     // /api/olaylar · /api/sistem · /api/sohbet
} as const;
