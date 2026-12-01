import pg from 'pg';
import {hash,Algorithm} from '@node-rs/argon2';
import {randomUUID} from 'node:crypto';
if(process.env.VERIFY_ORIGIN!=='http://127.0.0.1:13033')throw new Error('Disposable verification only');
const db=new pg.Pool({connectionString:process.env.VERIFY_ADMIN_URL});
try{await db.query('INSERT INTO app_users(id,username,password_hash) VALUES($1,$2,$3) ON CONFLICT(username) DO NOTHING',[randomUUID(),'verify.browser',await hash('Synthetic-Verification-Only-2026!',{algorithm:Algorithm.Argon2id,memoryCost:19456,timeCost:2,parallelism:1})]);console.log('Synthetic browser fixture ready in the disposable database.');}finally{await db.end();}
