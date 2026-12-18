# Backup e Restauração — PostgreSQL

## 1. Estratégia

- **Formato:** `pg_dump -Fc` (formato custom comprimido, compatível com `pg_restore --list` para verificação de integridade).
- **Nomenclatura:** `chegar_na_palavra_YYYYMMDD_HHMMSS.dump` (nunca sobrescreve backups anteriores).
- **Retenção recomendada:** `14` dias para backups diários (`BACKUP_RETENTION_DAYS=14`), mais cópia semanal/mensal fora da VPS.

---

## 2. Backup Manual e Automático (Linux / VPS)

```bash
chmod +x infrastructure/scripts/backup.sh infrastructure/scripts/restore.sh

# Backup manual
BACKUP_DIR=/var/backups/chegar-na-palavra ./infrastructure/scripts/backup.sh
```

Para agendar backup diário às 03:00 via `cron` (`crontab -e`):
```cron
0 3 * * * BACKUP_DIR=/var/backups/chegar-na-palavra /caminho/chegar-na-palavra/infrastructure/scripts/backup.sh >> /var/log/chegar-backup.log 2>&1
```

---

## 3. Restauração e Verificação de Integridade

```bash
# Verificar integridade antes de restaurar
docker exec -i chegar-postgres-prod pg_restore --list < /var/backups/chegar-na-palavra/arquivo.dump

# Restaurar em banco de teste ou produção
./infrastructure/scripts/restore.sh /var/backups/chegar-na-palavra/arquivo.dump chegar_na_palavra
```

No Windows local, o script `infrastructure/scripts/backup-and-verify.ps1` executa `pg_dump`, valida `pg_restore --list`, restaura em um banco temporário separado (`chegar_na_palavra_restore_test`), confere as contagens e remove o banco temporário.
