import type {SocialPost} from '../types';
export type SparkSearchForm = {work:string;name:string;version:string;scopes:string[]};
export type SparkCitation = {title:string;description:string;url:string};
export type SparkCandidate = {
  name:string; description:string; group?:string; source:'profile'|'canon'|'web'; evidence?:string;
  citations?:SparkCitation[]; knowledge?:'public'|'close'|'trusted';
};
export type SparkLoreDraft = {category:string;content:string;citations:SparkCitation[]};
export type SparkExtraction = {friends:SparkCandidate[];lore:SparkLoreDraft[]};
export type SparkExtractionMode = 'local'|'canon'|'web';
export function sparkExtractionMode(config:SparkConfig):SparkExtractionMode {
  const mode = config.extractionMode;
  return mode === 'web' || mode === 'canon' || mode === 'local' ? mode : config.allowCanon ? 'canon' : 'local';
}
export type SparkWorld = {background?:string;timeline?:string;publicIdentity?:string;rules?:string;secrets?:string};
export type SparkAccount = {
  group?:string; knowledge?:'public'|'close'|'trusted';
  discoveredAt?:number;
  cover?:string; profileCode?:string;
  id:string; handle:string; avatar:string; bio:string; note:string;
  kind:'user'|'character'|'friend'|'stranger'; anonymous:boolean; allowReveal:boolean;
};
export type SparkConfig = {
  chatRecall?:boolean;
  world?:SparkWorld;
  extractionMode?:SparkExtractionMode;
  searchForm?:SparkSearchForm;
  lore?:SparkLoreDraft[];
  picturePresetId?:string;
  selfiePresetId?:string;
  allowCanon?:boolean;
  allowSecret?:boolean;
  scopeId?:string;
  presetId:string; prompt:string; mode:'manual'|'chat'|'auto'; pictures:'text'|'tap'|'auto'; onlyChar:boolean;
  interests:string[]; accounts:SparkAccount[]; activeId:string; revision:string;
};
export type SparkDraft = {
  content:string; images:string[]; tags:string[]; story?:boolean; poll?:string[]; music?:string; title?:string;
};
export type SparkData = {
  secret?:SparkAccount;
  config:SparkConfig; posts:SocialPost[]; people:SparkAccount[]; follows:Record<string,string[]>;
  seen:Record<string,number>; readAt:number; storyViews:string[]; followTimes?:Record<string,number>;
};
export type SparkBatch = {
  secret?:SparkAccount;
  strangers:SparkAccount[];
  posts:(SparkDraft & {authorId:string; translation?:string; prompts?:string[]; descriptions?:string[]; photoType?:SocialPost['photoType']; likes?:string[]; comments?:{authorId:string;content:string;translation?:string;parentIndex?:number}[]})[];
  interactions:{postId:string;authorId:string;like?:boolean;content?:string;translation?:string;replyTo?:string;parentIndex?:number}[];
  translations?:{postId:string;commentId?:string;authorId:string;content:string;translation:string}[];
  follows:{from:string;to:string}[];
};
