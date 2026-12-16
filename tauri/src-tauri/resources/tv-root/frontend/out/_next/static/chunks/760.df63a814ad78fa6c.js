"use strict";(self.webpackChunk_N_E=self.webpackChunk_N_E||[]).push([[760],{6760:(e,t,i)=>{i.r(t),i.d(t,{clientAniListGenres:()=>w,clientCatalogAnimeAniList:()=>M,clientCatalogAnimeTop10:()=>N,clientDiscoverAnimeAniList:()=>E,clientFetchAniListUserCompleted:()=>C,clientSearchAnimeAniList:()=>$});let r=`
  id
  idMal
  title { romaji english native }
  format
  description(asHtml: false)
  coverImage { large extraLarge }
  bannerImage
  averageScore
  episodes
  duration
  genres
  startDate { year }
  popularity
  status
`,a=`
query AnimeHome(
  $page: Int = 1,
  $perPage: Int = 20,
  $seriesFormats: [MediaFormat],
  $movieFormats: [MediaFormat]
) {
  trending: Page(page: $page, perPage: $perPage) {
    media(type: ANIME, sort: TRENDING_DESC, isAdult: false) {
      ${r}
    }
  }
  popularSeries: Page(page: $page, perPage: $perPage) {
    media(
      type: ANIME
      sort: POPULARITY_DESC
      isAdult: false
      format_in: $seriesFormats
    ) {
      ${r}
    }
  }
  topSeries: Page(page: $page, perPage: $perPage) {
    media(
      type: ANIME
      sort: SCORE_DESC
      isAdult: false
      format_in: $seriesFormats
    ) {
      ${r}
    }
  }
  popularMovies: Page(page: $page, perPage: $perPage) {
    media(
      type: ANIME
      sort: POPULARITY_DESC
      isAdult: false
      format_in: $movieFormats
    ) {
      ${r}
    }
  }
  topMovies: Page(page: $page, perPage: $perPage) {
    media(
      type: ANIME
      sort: SCORE_DESC
      isAdult: false
      format_in: $movieFormats
    ) {
      ${r}
    }
  }
  newest: Page(page: $page, perPage: $perPage) {
    media(
      type: ANIME
      sort: START_DATE_DESC
      isAdult: false
      status_in: [RELEASING, FINISHED]
    ) {
      ${r}
    }
  }
  favourites: Page(page: $page, perPage: $perPage) {
    media(type: ANIME, sort: FAVOURITES_DESC, isAdult: false) {
      ${r}
    }
  }
}
`,l=["TV","TV_SHORT","ONA","OVA","SPECIAL"],n=["MOVIE"];function o(e){var t,i,r,a,l,n,o,s,u,d,p,g,m,c;let f=Number(e.id);if(!Number.isFinite(f))return null;let v="MOVIE"===e.format?"movie":"tv",h=Number(null!=(n=e.averageScore)?n:0),y=h>0?Math.round(h)/10:0,A=(null==(t=e.coverImage)?void 0:t.extraLarge)||(null==(i=e.coverImage)?void 0:i.large)||null,_=e.description?e.description.replace(/<br\s*\/?>/gi,"\n").replace(/<\/?[^>]+>/g,"").replace(/&nbsp;/g," ").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/\n{3,}/g,"\n\n").trim():"";return{id:f,media_type:v,title:(null==(p=e.title)||null==(g=p.english)?void 0:g.trim())||(null==p||null==(m=p.romaji)?void 0:m.trim())||(null==p||null==(c=p.native)?void 0:c.trim())||"Untitled",overview:_,poster_url:A,backdrop_url:e.bannerImage||A,rating:y,year:null!=(o=null==(r=e.startDate)?void 0:r.year)?o:null,episodes:null!=(s=e.episodes)?s:void 0,runtime:null!=(u=e.duration)?u:void 0,genres:(e.genres||[]).map((e,t)=>({id:t+1,name:e})),popularity:null!=(d=e.popularity)?d:void 0,original_title:(null==(a=e.title)?void 0:a.romaji)||(null==(l=e.title)?void 0:l.native)||null,status:e.status||void 0}}async function s(e,t){var i,r;let a,l=arguments.length>2&&void 0!==arguments[2]?arguments[2]:8e3,n=new AbortController,o=setTimeout(()=>n.abort(),l);try{a=await fetch("https://graphql.anilist.co",{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({query:e,variables:t}),signal:n.signal})}finally{clearTimeout(o)}if(!a.ok)throw Error(`AniList returned ${a.status}`);let s=await a.json();if(null==(i=s.errors)?void 0:i.length)throw Error((null==(r=s.errors[0])?void 0:r.message)||"AniList query failed");if(!s.data)throw Error("AniList returned no data");return s.data}async function u(e,t){try{let{canUseTvTmdbProxy:r,tvTmdbGet:a}=await i.e(387).then(i.bind(i,768));if(r()){let i=await a(e,t);if(i)return i;if("file:"===window.location.protocol)return null}else if("file:"===window.location.protocol)return null}catch{}if(!("e5f252111e019069960665646a2ec112".trim().length>0))return null;let r="e5f252111e019069960665646a2ec112".trim(),a=new URL(`https://api.themoviedb.org/3${e}`);for(let[e,i]of(r.startsWith("eyJ")||r.length>40||a.searchParams.set("api_key",r),Object.entries(t)))a.searchParams.set(e,i);let l=await fetch(a.toString());return l.ok?await l.json():null}let d=new Map,p="oxide_anilist_tmdb_map_v1";function g(){if("undefined"!=typeof sessionStorage)try{let e={};for(let[t,i]of d)e[t]=i;sessionStorage.setItem(p,JSON.stringify(e))}catch{}}async function m(e,t,i){var r;!function(){if("undefined"!=typeof sessionStorage&&!(d.size>0))try{let e=sessionStorage.getItem(p);if(!e)return;let t=JSON.parse(e);for(let[e,i]of Object.entries(t))Number.isFinite(i)&&d.set(e,i)}catch{}}();let a=(r=t.media_type,`${r}:${e}`),l=d.get(a);if(l)return l;let n=t.media_type,o="movie"===n?"/search/movie":"/search/tv",s=null;for(let e of i){if(!e.trim())continue;let i=await u(o,{query:e,include_adult:"false",page:"1"});for(let r of Array.isArray(null==i?void 0:i.results)?i.results:[]){let i=Number(r.id);if(!Number.isFinite(i))continue;let a=function(e,t,i,r){var a,l,n,o,s;let u=String("movie"===t?null!=(a=e.title)?a:"":null!=(l=e.name)?l:"").toLowerCase(),d=String("movie"===t?null!=(n=e.original_title)?n:"":null!=(o=e.original_name)?o:"").toLowerCase(),p=i.toLowerCase(),g=0;u===p||d===p?g+=50:(u.includes(p)||p.includes(u))&&(g+=20);let m=function(e,t){let i="movie"===t?e.release_date:e.first_air_date;if(!i||i.length<4)return null;let r=Number(i.slice(0,4));return Number.isFinite(r)?r:null}(e,t);return r&&m&&(m===r?g+=30:1>=Math.abs(m-r)?g+=10:g-=15),"ja"===e.original_language&&(g+=15),(Array.isArray(e.genre_ids)?e.genre_ids:[]).includes(16)&&(g+=10),g+=Number(null!=(s=e.popularity)?s:0)/100}(r,n,e,t.year);(!s||a>s.score)&&(s={id:i,score:a})}if(s&&s.score>=60)break}return!s||s.score<25?null:(d.set(a,s.id),s.id)}async function c(e,t,i){let r=0;async function a(){for(;r<e.length;){let t=r++;await i(e[t])}}await Promise.all(Array.from({length:Math.min(t,e.length||1)},()=>a()))}function f(e){return((null==e?void 0:e.media)||[]).filter(e=>!!e)}function v(e){let t=new Set,i=[];for(let r of e)t.has(r.id)||(t.add(r.id),i.push(r));return i}let h=`
query AnimeSearch($q: String, $page: Int = 1, $perPage: Int = 24) {
  Page(page: $page, perPage: $perPage) {
    pageInfo { total currentPage lastPage hasNextPage }
    media(
      type: ANIME
      search: $q
      isAdult: false
      sort: SEARCH_MATCH
    ) {
      ${r}
    }
  }
}
`,y=`
query AnimeDiscover(
  $page: Int = 1,
  $perPage: Int = 24,
  $sort: [MediaSort],
  $formats: [MediaFormat],
  $statuses: [MediaStatus],
  $genres: [String]
) {
  Page(page: $page, perPage: $perPage) {
    pageInfo { total currentPage lastPage hasNextPage }
    media(
      type: ANIME
      isAdult: false
      sort: $sort
      format_in: $formats
      status_in: $statuses
      genre_in: $genres
    ) {
      ${r}
    }
  }
}
`,A=`
query AnimeGenres {
  GenreCollection
}
`,_=["Action","Adventure","Comedy","Drama","Ecchi","Fantasy","Horror","Mahou Shoujo","Mecha","Music","Mystery","Psychological","Romance","Sci-Fi","Slice of Life","Sports","Supernatural","Thriller"];async function P(e){let t=arguments.length>1&&void 0!==arguments[1]?arguments[1]:6,i=new Map;return await c(e,t,async e=>{var t,r,a;let l=o(e);if(!l)return;let n=[...new Set([null==(t=e.title)?void 0:t.english,null==(r=e.title)?void 0:r.romaji,null==(a=e.title)?void 0:a.native,l.title].filter(e=>!!(e&&e.trim())).map(e=>e.trim()))],s=await m(e.id,l,n);s&&i.set(e.id,{...l,id:s})}),g(),v(e.map(e=>{var t;return null!=(t=i.get(e.id))?t:null}).filter(e=>!!e))}function S(e,t,i,r){var a,l,n;let o=null==e?void 0:e.pageInfo,s=Number(null!=(a=null==o?void 0:o.currentPage)?a:t)||t,u=Number(null!=(l=null==o?void 0:o.lastPage)?l:0),d=Number(null!=(n=null==o?void 0:o.total)?n:0),p=!!(null==o?void 0:o.hasNextPage);return{page:s,total_pages:Math.max(1,u>0?u:p||r>=i?s+1:s),total_results:d>0?d:r}}async function $(e){let t=arguments.length>1&&void 0!==arguments[1]?arguments[1]:1,i=e.trim();if(!i)return{results:[],page:t,total_pages:0};let r=await s(h,{q:i,page:t,perPage:24}),a=f(r.Page),l=await P(a),n=S(r.Page,t,24,l.length);return{results:l,...n}}async function w(){try{let e=((await s(A)).GenreCollection||[]).filter(e=>"string"==typeof e&&e.trim().length>0);if(e.length>0)return e.map((e,t)=>({id:t+1,name:e}))}catch{}return _.map((e,t)=>({id:t+1,name:e}))}async function E(e){var t,i,r,a,o;let u=null!=(i=e.page)?i:1,d=null!=(r=e.media)?r:"tv",p=null!=(o=({popular:"POPULARITY_DESC",trending:"TRENDING_DESC",rating:"SCORE_DESC",newest:"START_DATE_DESC",revenue:"POPULARITY_DESC"})[null!=(a=e.sort)?a:"popular"])?o:"POPULARITY_DESC",g=(null==(t=e.genreName)?void 0:t.trim())||null,m=await s(y,{page:u,perPage:24,sort:[p],formats:"movie"===d?n:l,statuses:"START_DATE_DESC"===p?["RELEASING","FINISHED"]:void 0,genres:g?[g]:void 0}),c=f(m.Page),v=await P(c),h=S(m.Page,u,24,v.length);return{results:v,...h}}async function N(){let e=arguments.length>0&&void 0!==arguments[0]?arguments[0]:10,t=Math.max(2*e,20),i=await s(y,{page:1,perPage:t,sort:["TRENDING_DESC"]});return(await P(f(i.Page))).slice(0,e)}async function M(){let e=await s(a,{page:1,perPage:16,seriesFormats:l,movieFormats:n}),t={trending:f(e.trending),popular_tv:f(e.popularSeries),top_rated_tv:f(e.topSeries),popular_movies:f(e.popularMovies),top_rated_movies:f(e.topMovies),newest:f(e.newest),favourites:f(e.favourites)},i=new Map;for(let e of Object.values(t))for(let t of e)i.set(t.id,t);let r=new Map;await c([...i.values()],8,async e=>{var t,i,a;let l=o(e);if(!l)return;let n=[...new Set([null==(t=e.title)?void 0:t.english,null==(i=e.title)?void 0:i.romaji,null==(a=e.title)?void 0:a.native,l.title].filter(e=>!!(e&&e.trim())).map(e=>e.trim()))],s=await m(e.id,l,n);s&&r.set(e.id,{...l,id:s})}),g();let u=function(e){let t=arguments.length>1&&void 0!==arguments[1]?arguments[1]:16;return v(e.map(e=>r.get(e.id)).filter(e=>!!e)).slice(0,t)};return{trending:u(t.trending),popular_tv:u(t.popular_tv,12),top_rated_tv:u(t.top_rated_tv),popular_movies:u(t.popular_movies,12),top_rated_movies:u(t.top_rated_movies),newest:u(t.newest),favourites:u(t.favourites)}}let I=`
query UserCompleted($userName: String) {
  MediaListCollection(userName: $userName, type: ANIME, status: COMPLETED) {
    lists {
      entries {
        score
        updatedAt
        completedAt { year month day }
        media {
          ${r}
        }
      }
    }
  }
}
`;function b(e){var t,i,r;let a=Number(null!=(t=null==e?void 0:e.year)?t:0);if(!Number.isFinite(a)||a<1900)return null;let l=Date.UTC(a,Math.max(1,Math.min(12,Number(null!=(i=null==e?void 0:e.month)?i:1)))-1,Math.max(1,Math.min(31,Number(null!=(r=null==e?void 0:e.day)?r:1))));return Number.isFinite(l)?l:null}async function C(e){var t,i;let r=arguments.length>1&&void 0!==arguments[1]?arguments[1]:200,a=e.trim().replace(/^@/,"");if(!a)throw Error("Enter your AniList username");let l=(await s(I,{userName:a},2e4)).MediaListCollection;if(!l)throw Error(`AniList user “${a}” not found, or their anime list is private`);let n=[];for(let e of l.lists||[]){for(let i of(null==e?void 0:e.entries)||[])if((null==i||null==(t=i.media)?void 0:t.id)&&(n.push(i),n.length>=r))break;if(n.length>=r)break}if(0===n.length)throw Error(`No completed anime found for @${a}`);n.sort((e,t)=>{var i,r;let a=null!=(i=b(e.completedAt))?i:"number"==typeof e.updatedAt?1e3*e.updatedAt:0;return(null!=(r=b(t.completedAt))?r:"number"==typeof t.updatedAt?1e3*t.updatedAt:0)-a});let u=n.map(e=>e.media).filter(e=>!!(null==e?void 0:e.id)),d=new Map;await c(u,6,async e=>{var t,i,r;let a=o(e);if(!a)return;let l=[...new Set([null==(t=e.title)?void 0:t.english,null==(i=e.title)?void 0:i.romaji,null==(r=e.title)?void 0:r.native,a.title].filter(e=>!!(e&&e.trim())).map(e=>e.trim()))],n=await m(e.id,a,l);n&&d.set(e.id,{...a,id:n})}),g();let p=[],f=new Set;for(let e of n){let t=e.media;if(!(null==t?void 0:t.id))continue;let r=d.get(t.id);if(!(null==r?void 0:r.id))continue;let a=`${r.media_type}:${r.id}`;if(f.has(a))continue;f.add(a);let l="number"==typeof e.score&&e.score>0?e.score:null;p.push({item:r,score:l,completedAtMs:null!=(i=b(e.completedAt))?i:"number"==typeof e.updatedAt?1e3*e.updatedAt:null})}return p}}}]);