import { useState } from 'react';
import { api } from '../lib/api';
import { useAction } from '../lib/hooks';
import type { Client } from '../lib/types';
import { Input, Switch } from '../ui/fields';
import { Form } from '../ui/form';

export function ClientForm({ client, onClose, onCreated }: { client?: Client; onClose: () => void; onCreated?: (client: Client) => void }) {
  const [name, setName] = useState(client?.name ?? '');
  const [phone, setPhone] = useState(client?.phone ?? '');
  const [doNotCall, setDoNotCall] = useState(client?.doNotCall ?? false);
  const save = useAction(
    () => {
      const data = { name: name.trim() || null, phone, doNotCall };
      return client ? api<Client>('PATCH', `/api/clients/${client.id}`, data) : api<Client>('POST', '/api/clients', data);
    },
    {
      success: client ? 'Client saved' : 'Client added',
      onDone: saved => {
        onClose();
        if (!client) onCreated?.(saved);
      },
    },
  );
  return (
    <Form title={client ? 'Edit client' : 'Add client'} submit={client ? 'Save' : 'Add client'} needs={{ Phone: phone }} pending={save.isPending} onSubmit={() => save.mutate()} onClose={onClose}>
      <Input label="Phone" keyboardType="phone-pad" placeholder="98765 43210" hint="10-digit Indian number" value={phone} onChangeText={setPhone} />
      <Input label="Name" maxLength={100} autoCapitalize="words" value={name} onChangeText={setName} />
      <Switch label="Do not call" hint="The AI never calls this client. They can still call the clinic." checked={doNotCall} onChange={setDoNotCall} />
    </Form>
  );
}
