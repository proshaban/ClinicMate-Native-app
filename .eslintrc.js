module.exports = {
  root: true,
  extends: '@react-native',
  rules: {
    // `void` marks promises that nobody waits for
    'no-void': 'off',
    // Only what depends on the colours or the screen is written inline
    'react-native/no-inline-styles': 'off',
    // Lists get functions that draw a row
    'react/no-unstable-nested-components': ['warn', { allowAsProps: true, propNamePattern: '{render*,row}' }],
    '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }],
  },
};
