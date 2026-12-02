import {captureMonzoReturn,clearMonzoReturn} from '@/lib/server/monzo/return';
import {json} from '@/lib/server/http';
export const runtime='nodejs';
export function GET(request:Request){try{return captureMonzoReturn(request);}catch{return clearMonzoReturn(json({error:'Monzo return could not be verified. Start authorisation again.'},400));}}
