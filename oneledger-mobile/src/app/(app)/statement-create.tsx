import {useCallback} from 'react';
import {Button,EmptyState,Screen,ScreenHeader,Text} from '@/components/ds';
import {useQuery} from '@/hooks/useQuery';
import {useActiveSpace} from '@/features/spaces/ActiveSpaceProvider';
import {fetchDocumentOptions} from '@/features/statements/generation';
import {StatementForm} from '@/features/statements/StatementForm';
import {useMessages} from '@/i18n/messages';
export default function CreateStatement(){
 const m=useMessages();const words=m.planning.statements;const {activeId}=useActiveSpace();const load=useCallback(()=>fetchDocumentOptions(),[]);const query=useQuery(load);
 return <Screen><ScreenHeader title={words.create}/>{!query.data?<Text color="textMuted">{query.error?m.planning.loadFailed:words.loadingAccounts}</Text>:!query.data.ok?<EmptyState title={query.data.message} action={<Button label={m.common.tryAgain} onPress={query.refresh}/>}/>:!query.data.value.sources.length?<EmptyState title={words.noAccountsTitle} description={words.noAccountsDescription}/>:<StatementForm key={activeId} options={query.data.value}/>}</Screen>;
}
