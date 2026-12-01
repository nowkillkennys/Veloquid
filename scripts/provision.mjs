import {hash,Algorithm} from '@node-rs/argon2';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
let input='';for await(const chunk of process.stdin){input+=chunk;if(input.length>8192)throw new Error('Input too large')}
const data=JSON.parse(input),username=String(data.username??'').trim().toLowerCase(),password=data.password;
if(!/^[a-z0-9][a-z0-9._-]{2,63}$/.test(username)||typeof password!=='string'||password.length<16||password.length>1024)throw new Error('Supply a valid username and 16–1024 character password via stdin');
if(!process.env.VELOQUID_PROVISION_DATABASE_URL)throw new Error('Provisioning is available only through the tools service');
const passwordHash=await hash(password,{algorithm:Algorithm.Argon2id,memoryCost:19456,timeCost:2,parallelism:1});const pool=new pg.Pool({connectionString:process.env.VELOQUID_PROVISION_DATABASE_URL});try{await pool.query('INSERT INTO app_users(id,username,password_hash) VALUES($1,$2,$3)',[randomUUID(),username,passwordHash]);console.log('Demo sign-in provisioned. Password was not printed.')}finally{await pool.end()}
