import { Plus } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { api } from '../lib/api';
import { useAction, useApi, useMe } from '../lib/hooks';
import type { Member, Named, Role } from '../lib/types';
import { Badge, Btn, Empty, Loaded, Row, Rows, Screen } from '../ui/basics';
import { Input, Select, Switch } from '../ui/fields';
import { Form } from '../ui/form';
import { layout } from '../ui/theme';

const PASSWORD_HINT = 'At least 12 characters. They choose their own at the first login.';

export default function TeamPage() {
  const { can, me } = useMe();
  const team = useApi<Member[]>('/api/team');
  const [form, setForm] = useState<{ kind: 'add' } | { kind: 'edit' | 'move'; member: Member } | null>(null);
  const close = () => setForm(null);
  const manages = can('team.manage');
  const mayMove = can('team.manage', 'patients.assign', 'patients.view_all');
  return (
    <Screen onRefresh={team.refetch}>
      {can('team.manage', 'roles.view') && <Btn kind="primary" icon={Plus} title="Add member" onPress={() => setForm({ kind: 'add' })} />}
      <Loaded query={team}>
        {members => (
          <>
            {members.length ? (
              <Rows>
                {members.map(m => (
                  <Row
                    key={m.id}
                    title={m.id === me?.id ? `${m.name} (you)` : m.name}
                    note={`${m.role.name} · ${m._count.patients === 1 ? '1 patient' : `${m._count.patients} patients`}\n${m.email}`}
                    right={!m.active ? <Badge>Not active</Badge> : m.mustChangePassword ? <Badge tone="warn">Not logged in yet</Badge> : <Badge tone="good">Active</Badge>}
                    below={
                      manages && (
                        <View style={[layout.wrap, styles.buttons]}>
                          <Btn small title="Edit" onPress={() => setForm({ kind: 'edit', member: m })} />
                          {mayMove && m._count.patients > 0 && <Btn small title="Move patients" onPress={() => setForm({ kind: 'move', member: m })} />}
                        </View>
                      )
                    }
                  />
                ))}
              </Rows>
            ) : (
              <Empty>Nobody here yet.</Empty>
            )}
            {form?.kind === 'add' && <AddForm onClose={close} />}
            {form?.kind === 'edit' && <EditForm member={form.member} own={form.member.id === me?.id} onClose={close} />}
            {form?.kind === 'move' && <MoveForm member={form.member} others={members.filter(m => m.active && m.id !== form.member.id)} onClose={close} />}
          </>
        )}
      </Loaded>
    </Screen>
  );
}

const useRoles = () => {
  const { can } = useMe();
  return useApi<Role[]>('/api/roles', { enabled: can('roles.view') }).data ?? [];
};
const named = (list: Named[]) => list.map(x => ({ value: x.id, label: x.name }));
const plain = { autoCapitalize: 'none', autoCorrect: false, autoComplete: 'off' } as const;

function AddForm({ onClose }: { onClose: () => void }) {
  const roles = useRoles();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [roleId, setRoleId] = useState('');
  const [password, setPassword] = useState('');
  const save = useAction(() => api('POST', '/api/team', { name, email: email.trim(), roleId, password }), {
    success: 'Member added. Give them the email and first password yourself.',
    onDone: onClose,
  });
  return (
    <Form title="Add member" submit="Add member" needs={{ Name: name, Email: email, Role: roleId, 'First password': password }} pending={save.isPending} onSubmit={() => save.mutate()} onClose={onClose}>
      <Input label="Name" maxLength={100} autoCapitalize="words" value={name} onChangeText={setName} />
      <Input label="Email" keyboardType="email-address" {...plain} value={email} onChangeText={setEmail} />
      <Select label="Role" empty="Choose a role" options={named(roles)} value={roleId} onChange={setRoleId} />
      <Input label="First password" {...plain} hint={PASSWORD_HINT} value={password} onChangeText={setPassword} />
    </Form>
  );
}

function EditForm({ member: m, own, onClose }: { member: Member; own: boolean; onClose: () => void }) {
  const roles = useRoles();
  const [name, setName] = useState(m.name);
  const [email, setEmail] = useState(m.email);
  const [roleId, setRoleId] = useState(m.role.id);
  const [active, setActive] = useState(m.active);
  const [password, setPassword] = useState('');
  const save = useAction(() => api('PATCH', `/api/team/${m.id}`, { name, email: email.trim(), roleId, active, ...(password ? { password } : {}) }), {
    success: 'Member saved',
    onDone: onClose,
  });
  return (
    <Form title={`Edit ${m.name}`} needs={{ Name: name, Email: email }} pending={save.isPending} onSubmit={() => save.mutate()} onClose={onClose}>
      <Input label="Name" maxLength={100} autoCapitalize="words" value={name} onChangeText={setName} />
      <Input label="Email" keyboardType="email-address" {...plain} value={email} onChangeText={setEmail} />
      <Select label="Role" options={named(roles.length ? roles : [m.role])} value={roleId} onChange={setRoleId} />
      {!own && (
        <>
          <Input label="New password" {...plain} placeholder="Leave empty to keep it" hint={`${PASSWORD_HINT} Signs them out everywhere.`} value={password} onChangeText={setPassword} />
          <Switch
            label="Active"
            hint={m._count.patients ? `Turning this off needs their ${m._count.patients} patients moved first.` : 'Without this they can’t log in. Their calls and summaries stay.'}
            checked={active}
            onChange={setActive}
          />
        </>
      )}
    </Form>
  );
}

function MoveForm({ member: m, others, onClose }: { member: Member; others: Member[]; onClose: () => void }) {
  const [to, setTo] = useState('');
  const move = useAction(() => api('POST', `/api/team/${m.id}/reassign`, { toUserId: to }), { success: 'Patients moved', onDone: onClose });
  return (
    <Form title="Move patients" submit="Move" needs={{ 'who gets them': to }} pending={move.isPending} onSubmit={() => move.mutate()} onClose={onClose}>
      <Select label={`Give all ${m._count.patients} patients of ${m.name} to`} empty="Choose a member" options={named(others)} value={to} onChange={setTo} />
    </Form>
  );
}

const styles = StyleSheet.create({ buttons: { marginTop: 6 } });
