import { Plus } from 'lucide-react-native';
import { useState } from 'react';
import { useApiList, useMe } from '../lib/hooks';
import { clientName, showPhone } from '../lib/labels';
import type { ClientRow } from '../lib/types';
import { useNav } from '../nav';
import { ClientForm } from '../parts/client-form';
import { LongList } from '../parts/rows';
import { Badge, Btn, Row, Txt } from '../ui/basics';
import { SearchBox } from '../ui/fields';

export default function ClientsPage() {
  const { can } = useMe();
  const nav = useNav();
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState('');
  const clients = useApiList<ClientRow>('/api/clients', { q });
  return (
    <>
      <LongList
        query={clients}
        empty="No clients found."
        head={
          <>
            <Txt soft>One per phone number, each with one or more patients.</Txt>
            <SearchBox placeholder="Search client, patient or phone" onSearch={setQ} />
            {can('clients.create') && <Btn kind="primary" icon={Plus} title="Add client" onPress={() => setAdding(true)} />}
          </>
        }
        row={c => (
          <Row
            title={clientName(c)}
            note={[c.name && showPhone(c.phone), c.patients.map(p => p.name).join(', ')].filter(Boolean).join(' · ')}
            right={c.doNotCall && <Badge tone="warn">Do not call</Badge>}
            onPress={() => nav.navigate('Client', { id: c.id })}
          />
        )}
      />
      {adding && <ClientForm onClose={() => setAdding(false)} onCreated={c => nav.navigate('Client', { id: c.id })} />}
    </>
  );
}
