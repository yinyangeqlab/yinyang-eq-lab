import {ACCOUNT_SYNC_NOTICE_VERSION} from '@/lib/account-sync-notice.mjs';
import {VOTE_DATA_NOTICE_VERSION} from '@/lib/vote-data-notice';
import {ACTIVITY_MONITORING_NOTICE_VERSION} from '@/lib/activity-monitoring';
import {PERSONAL_RESEARCH_NOTICE_VERSION} from '@/lib/personal-research-notice';
import {COMMUNITY_NOTICE_VERSION} from '@/lib/community-notice';
import {RETROSPECTIVE_NOTICE_VERSION} from '@/lib/legacy-notice';
export type ParticipationChoices={
  syncEnabled?:boolean;
  submit:boolean;
  shareMusic:boolean;
  activityMonitoring:boolean;
  personalResearch:boolean;
  community:boolean;
  nickname?:string;
  historical?:Record<string,boolean>;
  expectedAgreedAt?:number|null
};
// One reviewed Save acknowledges each enabled notice and saves all current choices atomically.
// expectedAgreedAt is the agreement time an editor loaded while participating. The server refuses the save if the
// account has since withdrawn or agreed again, so an old tab can't undo a withdrawal. A withdrawal never sends it, so
// syncEnabled and nickname are left out unless they were changed in the form: nothing checks them for a newer value.
export function participationChoiceBody(choice:ParticipationChoices){
 const enabled=choice.submit;
 return {
   ...(choice.syncEnabled!==undefined
     ?{syncEnabled:choice.syncEnabled,...(choice.syncEnabled?{syncAcknowledged:true,syncNoticeVersion:ACCOUNT_SYNC_NOTICE_VERSION}:{})}
     :{}),
   submissionsEnabled:enabled,
   shareMusic:enabled&&choice.shareMusic,
   activityMonitoringEnabled:enabled&&choice.activityMonitoring,
   personalResearchEnabled:enabled&&choice.personalResearch,
   communityEnabled:enabled&&choice.community,
 ...(choice.historical
   ?{
     retrospectiveChoices:Object.entries(choice.historical).map(([studyId,selected])=>({studyId,enabled:enabled&&selected})),
     retrospectiveAcknowledged:enabled&&Object.values(choice.historical).some(Boolean),
     retrospectiveNoticeVersion:RETROSPECTIVE_NOTICE_VERSION
   }
   :{}),
 ...(choice.nickname!==undefined?{nickname:choice.nickname}:{}),...(enabled?{acknowledged:true,noticeVersion:VOTE_DATA_NOTICE_VERSION}:{}),
 ...(enabled&&choice.expectedAgreedAt!==undefined?{expectedAgreedAt:choice.expectedAgreedAt}:{}),
 ...(enabled&&choice.activityMonitoring
   ?{activityMonitoringAcknowledged:true,activityMonitoringNoticeVersion:ACTIVITY_MONITORING_NOTICE_VERSION}
   :{}),
 ...(enabled&&choice.personalResearch
   ?{personalResearchAcknowledged:true,personalResearchNoticeVersion:PERSONAL_RESEARCH_NOTICE_VERSION}
   :{}),
 ...(enabled&&choice.community?{communityAcknowledged:true,communityNoticeVersion:COMMUNITY_NOTICE_VERSION}:{})};
}

/** Browser storage key, set to "1" once this browser has put the Personal sharing choice to the listener, so the
 *  one-time question on Listen is not asked again. */
export const PERSONAL_SHARE_ASKED = "yinyang-personal-share-asked";
