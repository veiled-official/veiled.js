export type IdResolvable = string | { readonly id: string };

export function resolveId(target: IdResolvable): string {
  return typeof target === 'string' ? target : target.id;
}
