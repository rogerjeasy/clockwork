import { describe, expect, it } from 'vitest';
import { webLink } from './webLink';

describe('webLink', () => {
  it('keeps http and https addresses and drops every other scheme', () => {
    expect(webLink('https://github.com/acme/pay/pull/7')).toBe(
      'https://github.com/acme/pay/pull/7',
    );
    expect(webLink('http://ci.example/run/1')).toBe('http://ci.example/run/1');
    expect(webLink('javascript:alert(1)')).toBeNull();
    expect(webLink('JaVaScRiPt:alert(1)')).toBeNull();
    expect(webLink('data:text/html,<script>x</script>')).toBeNull();
    expect(webLink('not a url')).toBeNull();
    expect(webLink(null)).toBeNull();
    expect(webLink(undefined)).toBeNull();
  });
});
