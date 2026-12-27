# Contributing

Bug reports, questions and small fixes are welcome. For anything larger, please open an issue first so we can agree the approach.

1. Follow the setup steps in the [README](README.md).
2. Keep each pull request to one change, and add a test when behaviour changes.
3. Run the checks below before opening it.

```
python -m pytest
cd web
npm run typecheck
npm test
npm run build
```

Flights and hotels must stay clearly labelled as mock data. Tests must not need an API key. If you edit the policy text, update both copies. Contributions are accepted under the [MIT licence](LICENSE).
