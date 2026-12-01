// Verifies only a generated disposable project's PDF worker boundary.
import {readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
const s=JSON.parse(await readFile('.local/verification/state.json','utf8'));
if(!/^veloquid-check-[a-f0-9]{8}$/.test(s.project)||s.config!=='.local/verification/compose.env'||s.compose!=='compose.verification.yml')throw Error('Disposable verification scope required');
const compose=['compose','-p',s.project,'--env-file',s.config,'-f',s.compose];
function run(args){const result=spawnSync('docker',[...compose,...args],{encoding:'utf8'});if(result.error||result.status!==0)throw Error('Disposable extractor isolation check failed');return result.stdout.trim();}
const ip=run(['exec','-T','db','hostname','-i']).split(/\s+/)[0];
if(!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip))throw Error('Disposable database address unavailable');
// A positive control ensures this database address is live before testing denial.
const connect=`const net=require('node:net');const socket=net.connect({host:${JSON.stringify(ip)},port:5432});socket.setTimeout(1500);socket.on('connect',()=>{socket.destroy();process.exit(0)});socket.on('error',()=>process.exit(1));socket.on('timeout',()=>process.exit(1));`;
run(['run','--rm','--no-deps','verify','-e',connect]);
const denied=`const net=require('node:net');const fs=require('node:fs');if(Object.keys(process.env).some(k=>/DATABASE|PASSWORD|SECRET|TOKEN|(^|_)KEY($|_)/i.test(k)))process.exit(1);if(fs.readdirSync('/tmp').some(n=>n.startsWith('workspace-pdf-')))process.exit(1);const socket=net.connect({host:${JSON.stringify(ip)},port:5432});socket.setTimeout(1500);socket.on('connect',()=>{socket.destroy();process.exit(1)});socket.on('error',e=>process.exit(['ENETUNREACH','EHOSTUNREACH','EACCES'].includes(e.code)?0:1));socket.on('timeout',()=>process.exit(1));`;
run(['exec','-T','extractor','node','-e',denied]);
console.log('PDF worker has no credential/key environment or leftover extraction directories; database TCP access denied with a live-address positive control.');
