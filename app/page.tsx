import {redirect} from 'next/navigation';
export default async function Home({searchParams}:{searchParams:Promise<{monzo_return?:string|string[]}>}){
 const params=await searchParams;
 redirect(params.monzo_return==='1'?'/accounts?monzo_return=1#monzodirect':'/accounts');
}
