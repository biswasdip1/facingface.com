/** NON-PRODUCTION preview harness. Production remains npm run build && npm start.
 * This file never imports the backend, reads credentials, or connects to a database.
 * All /api requests terminate here. Sample mutations are memory-only; unsupported
 * operations fail explicitly. Do not deploy this server or use it for real accounts.
 */
import express from 'express';
import { createServer } from 'vite';
import superjson from 'superjson';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = express();
app.use(express.json({limit:'1mb'}));
app.use('/__preview__/assets', express.static(path.join(root,'qa/assets')));
const photo='/__preview__/assets/phewa-lake-jean-marie-hullot.jpg';
const date=new Date('2026-12-02T12:00:00Z');
const baseUser={emailVerified:true,role:'user',avatar:null,coverPhoto:photo,coverCropY:50,createdAt:new Date('2025-03-18'),updatedAt:date,lastSignedIn:date,lastSeenAt:date,lastCallsSeenAt:date,suspendedUntil:null,isVerified:false,hometown:'Pokhara, Nepal',currentLocation:'Kathmandu, Nepal',currentRole:'Community storyteller',website:null,youtubeChannel:null,hobby:'Photography & weekend walks',birthDay:12,birthMonth:4,phone:null,phoneVerified:false};
const users={101:{...baseUser,id:101,name:'Aarav Sharma',email:'aarav@example.invalid',openId:'preview-101',bio:'Collecting little moments, mountain stories and good conversations. Based in Kathmandu.'},102:{...baseUser,id:102,name:'Maya Gurung',email:'maya@example.invalid',openId:'preview-102',bio:'Outside whenever possible. Sharing the places and people that make Nepal feel like home.'},103:{...baseUser,id:103,name:'Suman Rai',email:'suman@example.invalid',openId:'preview-103',coverPhoto:null,bio:'Making room for more creativity in everyday life.'}};
// Invented profiles/headlines for layout QA only; none are live members or news.
users[104]={...baseUser,id:104,name:'Nisha Thapa',email:'nisha@example.invalid',openId:'preview-104',bio:null};
users[105]={...baseUser,id:105,name:'Rohan Shrestha',email:'rohan@example.invalid',openId:'preview-105',bio:null};
const sampleHeadlines=[
 {title:'Sample headline: Neighbours plan a weekend photography walk through the city',language:'en'},
 {title:'नमुना समाचार: समुदायको पुस्तक साटासाट कार्यक्रमको तयारी',language:'ne'},
 {title:'Sample headline: A new community garden brings friends and families together',language:'en'},
 {title:'नमुना समाचार: स्थानीय कला र सिर्जनाबारे खुला संवाद',language:'ne'},
].map((item,index)=>({...item,sourceName:'Sample bulletin · invented',link:`https://example.invalid/sample-news/${index+1}`,publishedAt:date.toISOString()}));
const post=(id,authorId,text,extra={})=>({id,authorId,text,mediaUrl:null,mediaType:null,photo2Url:null,photo3Url:null,photo1Caption:null,photo2Caption:null,photo3Caption:null,photo1Alt:null,photo2Alt:null,photo3Alt:null,linkUrl:null,linkTitle:null,linkDescription:null,linkImage:null,linkSiteName:null,pageId:null,audience:'public',taggedPeople:null,feeling:null,checkInLocation:null,docUrl:null,docName:null,docSize:null,docType:null,bgColor:null,audioUrl:null,audioName:null,audioDuration:null,resharedFromId:null,reshareComment:null,isPinned:false,videoViews:0,editedAt:null,hideEditHistory:false,createdAt:date,updatedAt:date,...extra});
let posts=[post(201,102,'Some places make you slow down. An early morning by Phewa Lake, with the mountains keeping us company.\n\nWhere do you go when you need a little quiet?',{mediaUrl:photo,mediaType:'image',photo1Alt:'Phewa Lake and the Annapurna mountain range in Pokhara, Nepal',photo1Caption:'Sample photograph: Jean-Marie Hullot · CC BY 2.0',checkInLocation:'Phewa Lake, Pokhara'}),post(202,103,'A small reminder for today: you don’t have to travel far to find something worth sharing. A kind conversation, a new idea, a walk around the neighbourhood.\n\nWhat has made your week a little brighter?'),post(203,101,'Hello, FacingFace. Here’s to more real conversations and the little moments that connect us.\n\nI’m planning a community photo walk this weekend. Anyone interested?',{isPinned:true})];
let comments=[{id:301,postId:201,authorId:103,parentId:null,text:'That view never gets old. Thank you for sharing a little calm with us.',createdAt:date,updatedAt:date}];
const reactions=new Map(),saved=new Set(); let following=true; const unknown=new Set();
const countsFor=(id)=>({counts:{like:18,love:9,...(reactions.has(id)?{[reactions.get(id)]:10}:{})},total:27+(reactions.has(id)?1:0),myReaction:reactions.get(id)??null,reactors:[{userId:103,name:'Suman Rai',avatar:null,reaction:'love'}]});
const feed=(items)=>({posts:items,authors:users,likeCounts:Object.fromEntries(items.map(p=>[p.id,27])),commentCounts:{201:comments.length},resharedPosts:{},resharedAuthors:{}});
function resolve(name,input={},guest=false,method='GET'){
 const i=input??{};
 if(name==='auth.me')return guest?null:users[101];
 if(name==='auth.logout')return {success:true};
 if(name==='posts.feed')return feed(i.offset?[]:posts);
 if(name==='posts.getByUser')return posts.filter(p=>p.authorId===i.userId);
 if(name==='users.getProfile')return {user:users[i.userId]??null,followerCount:248,followingCount:136,postCount:posts.filter(p=>p.authorId===i.userId).length};
 if(name==='users.profileViewerSummary')return {totalCount:12,recentViewers:[102,103,104,105].map(userId=>({id:userId,userId,name:users[userId].name,avatar:users[userId].avatar,viewedAt:date}))};
 if(name==='users.recordProfileView')return {success:true};
 if(name==='follows.status')return {following};
 if(name==='follows.toggle'){following=!following;return {following};}
 if(name==='friends.status')return {status:'none'};
 if(name==='friends.pendingCount')return {count:2};
 if(name==='blocks.check')return {iBlocked:false,blockedMe:false};
 if(name==='postReactions.getCounts')return countsFor(i.postId);
 if(name==='postReactions.set'){if(i.reaction)reactions.set(i.postId,i.reaction);else reactions.delete(i.postId);return {success:true};}
 if(name==='reactions.getCounts')return {counts:{},myReactions:[]};
 if(name==='bookmarks.isBookmarked')return {bookmarked:saved.has(i.postId)};
 if(name==='bookmarks.toggle'){saved.has(i.postId)?saved.delete(i.postId):saved.add(i.postId);return {bookmarked:saved.has(i.postId)};}
 if(name==='bookmarks.getCounts'||name==='shares.getCounts'||name==='posts.getReshareCount')return Object.fromEntries((i.postIds??[]).map(id=>[id,0]));
 if(name==='bookmarks.getSaved')return feed(posts.filter(p=>saved.has(p.id)));
 if(name==='comments.list')return {comments:comments.filter(c=>c.postId===i.postId),authors:users,likeCounts:{},likedIds:[]};
 if(name==='comments.create'){const c={...i,id:400+comments.length,authorId:101,parentId:i.parentId??null,createdAt:new Date(),updatedAt:new Date()};comments.push(c);return c;}
 if(name==='posts.getById'){const p=posts.find(p=>p.id===i.postId);return p?{post:p,author:users[p.authorId],likeCount:27,commentCount:1,resharedPost:null,resharedAuthor:null}:null;}
 if(name==='posts.getLikedPostIds')return [];
 if(name==='polls.getForPost')return {poll:null};
 if(name==='stories.feed')return {stories:[],authors:users,viewedIds:[]};
 if(name==='stories.hasActive')return {hasActive:false};
 if(name==='events.getMy')return {events:[]};
 if(name==='events.birthdays')return {today:[],upcoming:[]};
 if(name==='recommendations.feed')return {...feed(posts.slice().reverse()),reasons:Object.fromEntries(posts.map(p=>[p.id,'recent_activity']))};
 if(name==='recommendations.settings')return {interests:[],learnFromActivity:false};
 if(name==='notifications.unreadCount')return {count:3};
 if(name==='dm.unreadCount')return {count:2};
 if(name==='callHistory.missedCount')return {count:1};
 if(name==='websiteNotice.getActive')return null;
 if(name==='push.getVapidPublicKey')return null;
 if(name==='auth.checkEmailVerified')return {verified:true};
 if(name==='users.search'||name==='search.users')return Object.values(users).filter(u=>u.name.toLowerCase().includes((i.query??i.search??'').toLowerCase()));
 if(name==='newsFeed.headlines')return sampleHeadlines;
 if(name==='feedNews.list')return [];
 if(method==='POST')throw new Error('Preview only: this action is disabled. No live data has been changed.');
 if(!unknown.has(name)){unknown.add(name);console.log('Fixture empty response:',name);}
 return [];
}
app.get('/__preview__/member',(_req,res)=>{res.setHeader('Set-Cookie','ff_preview_guest=; Path=/; Max-Age=0; SameSite=Lax');res.redirect('/');});
app.get('/__preview__/visitor',(_req,res)=>{res.setHeader('Set-Cookie','ff_preview_guest=1; Path=/; SameSite=Lax');res.redirect('/');});
app.get('/__preview__/status',(_req,res)=>res.json({sampleOnly:true,liveBackendConnected:false,unsupportedQueries:[...unknown]}));
app.all('/api/trpc/:paths',async(req,res)=>{
 const paths=req.params.paths.split(',');const batched=req.query.batch==='1';
 const raw=req.method==='GET'?JSON.parse(String(req.query.input??'{}')):req.body??{};
 const guest=(req.headers.cookie??'').includes('ff_preview_guest=1');
 const results=paths.map((name,n)=>{try{const val=batched?raw[n]:raw;const input=val?superjson.deserialize(val):undefined;return {result:{data:superjson.serialize(resolve(name,input,guest,req.method))}};}catch(error){return {error:{json:{message:String(error.message),code:-32003,data:{code:'FORBIDDEN',httpStatus:403,path:name}}}};}});
 if(paths.includes('auth.logout'))res.setHeader('Set-Cookie','ff_preview_guest=1; Path=/; SameSite=Lax');
 res.json(batched?results:results[0]);
});
app.use('/api',(_req,res)=>res.status(403).json({error:'Preview only. Live API and uploads are disabled.'}));
app.use('/socket.io',(_req,res)=>res.status(404).end());
const label='<aside id="sample-preview-label" style="position:fixed;bottom:88px;left:10px;z-index:2147483647;padding:7px 10px;max-width:285px;border-radius:9px;background:#173d37;color:#fff;font:11px/1.5 system-ui;box-shadow:0 2px 12px #0002">Preview only · sample content · no live account<br><a style="color:#d7f4e7" href="/__preview__/member">Sample member</a> · <a style="color:#d7f4e7" href="/__preview__/visitor">Visitor view</a><br><a style="color:#d7f4e7" href="https://commons.wikimedia.org/wiki/File:Phewa_Lake_in_Pokhara_%2815715573565%29.jpg" target="_blank" rel="noopener noreferrer">Photo: Jean-Marie Hullot</a> · <a style="color:#d7f4e7" href="https://creativecommons.org/licenses/by/2.0/" target="_blank" rel="noopener noreferrer">CC BY 2.0</a></aside>';
const vite=await createServer({configFile:path.join(root,'vite.config.ts'),server:{middlewareMode:true},plugins:[{name:'sample-preview-label',transformIndexHtml:html=>html.replace('</body>',label+'</body>')}]});
app.use(vite.middlewares);
const port=Number(process.env.PORT??3000);
app.listen(port,'0.0.0.0',()=>console.log(`Sample-only FacingFace preview listening on ${port}. Live backend is NOT connected.`));
