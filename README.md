# Retell Voice — single file

Everything lives in **`retell.js`**.

```bash
npm install
cp .env.example .env   # add RETELL_API_KEY

npm test        # simulate payloads (no call)
npm run call    # browser voice → http://localhost:3333
npm run phone   # outbound to your mobile
```
