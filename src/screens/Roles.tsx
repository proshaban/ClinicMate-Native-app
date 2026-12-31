import { Pencil, Plus, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { api } from '../lib/api';
import { useAction, useApi, useMe } from '../lib/hooks';
import type { Role } from '../lib/types';
import { ask, Btn, Card, IconBtn, Loaded, Screen, Txt } from '../ui/basics';
import { Checkbox, Input } from '../ui/fields';
import { Form } from '../ui/form';
import { layout } from '../ui/theme';

type Permission = { key: string; label: string };

export default function RolesPage() {
  const { can } = useMe();
  const roles = useApi<Role[]>('/api/roles');
  const { data: permissions = [] } = useApi<Permission[]>('/api/roles/permissions');
  const [editing, setEditing] = useState<Role | 'new' | null>(null);
  const remove = useAction((r: Role) => api('DELETE', `/api/roles/${r.id}`), { success: 'Role deleted' });
  const may = can('roles.manage');
  return (
    <Screen onRefresh={roles.refetch}>
      <Txt soft>What each kind of team member may see and do.</Txt>
      {may && <Btn kind="primary" icon={Plus} title="Add role" onPress={() => setEditing('new')} />}
      <Loaded query={roles}>
        {list =>
          list.map(r => (
            <Card key={r.id} style={layout.gap}>
              <View style={layout.between}>
                <View style={layout.fill}>
                  <Txt size={18} bold>
                    {r.name}
                  </Txt>
                  <Txt size={14} soft>
                    {r._count.users === 1 ? '1 member' : `${r._count.users} members`}
                  </Txt>
                </View>
                {may && !r.isSystem && (
                  <View style={layout.row}>
                    <IconBtn label={`Edit ${r.name}`} icon={Pencil} onPress={() => setEditing(r)} />
                    <IconBtn label={`Delete ${r.name}`} icon={Trash2} onPress={() => ask('Delete role', `“${r.name}” will be gone for good.`, 'Delete', () => remove.mutate(r), true)} />
                  </View>
                )}
              </View>
              {r.isSystem ? (
                <Txt>Can do everything. This role can’t be changed.</Txt>
              ) : (
                <View style={styles.list}>
                  {permissions
                    .filter(p => r.permissions.includes(p.key))
                    .map(p => (
                      <Txt key={p.key} size={15}>
                        •  {p.label}
                      </Txt>
                    ))}
                </View>
              )}
            </Card>
          ))
        }
      </Loaded>
      {editing && <RoleForm role={editing === 'new' ? undefined : editing} permissions={permissions} onClose={() => setEditing(null)} />}
    </Screen>
  );
}

function RoleForm({ role, permissions, onClose }: { role?: Role; permissions: Permission[]; onClose: () => void }) {
  const { can } = useMe();
  const [name, setName] = useState(role?.name ?? '');
  const [chosen, setChosen] = useState(role?.permissions ?? []);
  const save = useAction(
    () => {
      const data = { name, permissions: chosen };
      return role ? api('PATCH', `/api/roles/${role.id}`, data) : api('POST', '/api/roles', data);
    },
    { success: 'Role saved', onDone: onClose },
  );
  const area = (p: Permission) => p.key.split('.')[0];
  return (
    <Form title={role ? 'Edit role' : 'Add role'} needs={{ Name: name }} pending={save.isPending} onSubmit={() => save.mutate()} onClose={onClose}>
      <Input label="Name" maxLength={60} value={name} onChangeText={setName} />
      {[...new Set(permissions.map(area))].map(group => (
        <View key={group}>
          <Txt bold style={styles.group}>
            {group}
          </Txt>
          {permissions
            .filter(p => area(p) === group)
            .map(p => (
              <Checkbox
                key={p.key}
                label={p.label}
                checked={chosen.includes(p.key)}
                disabled={!can(p.key)} // nobody can give what they don't have
                onChange={on => setChosen(on ? [...chosen, p.key] : chosen.filter(k => k !== p.key))}
              />
            ))}
        </View>
      ))}
    </Form>
  );
}

const styles = StyleSheet.create({ list: { gap: 2 }, group: { textTransform: 'capitalize' } });
