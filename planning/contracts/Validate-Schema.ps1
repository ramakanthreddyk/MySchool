param([string]$SchemaPath = "$PSScriptRoot/schema.json")
$ErrorActionPreference = 'Stop'
$schema = Get-Content -LiteralPath $SchemaPath -Raw | ConvertFrom-Json
$issues = [System.Collections.Generic.List[string]]::new()
$tables = @{}
$columnCount = 0
$fkCount = 0
foreach ($table in $schema.tables) {
    if ($tables.ContainsKey($table.name)) { $issues.Add("Duplicate table: $($table.name)") }
    $tables[$table.name] = $table
}
foreach ($table in $schema.tables) {
    $columns = @{}
    foreach ($column in $table.columns) {
        $columnCount++
        if ($columns.ContainsKey($column.name)) { $issues.Add("$($table.name): duplicate column $($column.name)") }
        $columns[$column.name] = $column
        if (-not $column.type -or $column.nullable -isnot [bool]) { $issues.Add("$($table.name).$($column.name): invalid type/nullability metadata") }
    }
    $keys = @(@{ columns = @($table.primary_key) })
    foreach ($unique in $table.unique) { $keys += @{ columns = @($unique) } }
    foreach ($key in $keys) {
        if ($key.columns.Count -eq 0) { $issues.Add("$($table.name): empty key") }
        foreach ($name in $key.columns) {
            if (-not $columns.ContainsKey($name)) { $issues.Add("$($table.name): key references absent column $name") }
        }
    }
    foreach ($name in $table.primary_key) {
        if ($columns.ContainsKey($name) -and $columns[$name].nullable) { $issues.Add("$($table.name): nullable primary-key column $name") }
    }
    if ($table.scope -eq 'tenant') {
        if (($table.primary_key -join ',') -ne 'tenant_id,id') { $issues.Add("$($table.name): invalid tenant primary key") }
        if (-not $columns.ContainsKey('tenant_id') -or $columns['tenant_id'].nullable) { $issues.Add("$($table.name): missing required tenant_id") }
    }
    foreach ($fk in $table.foreign_keys) {
        $fkCount++
        $target = $tables[$fk.referenced_table]
        if (-not $target) { $issues.Add("$($table.name): missing FK table $($fk.referenced_table)"); continue }
        if ($fk.columns.Count -ne $fk.referenced_columns.Count) { $issues.Add("$($table.name): FK arity mismatch"); continue }
        $targetColumns = @{}
        foreach ($column in $target.columns) { $targetColumns[$column.name] = $column }
        for ($i = 0; $i -lt $fk.columns.Count; $i++) {
            $sourceName = $fk.columns[$i]; $targetName = $fk.referenced_columns[$i]
            if (-not $columns.ContainsKey($sourceName) -or -not $targetColumns.ContainsKey($targetName)) {
                $issues.Add("$($table.name): absent FK column $sourceName -> $($target.name).$targetName")
            } elseif ($columns[$sourceName].type -ne $targetColumns[$targetName].type) {
                $issues.Add("$($table.name): FK type mismatch $sourceName -> $($target.name).$targetName")
            }
        }
        $targetKeys = @(@{ columns = @($target.primary_key) })
        foreach ($unique in $target.unique) { $targetKeys += @{ columns = @($unique) } }
        if (-not @($targetKeys | Where-Object { ($_.columns -join ',') -eq ($fk.referenced_columns -join ',') }).Count) {
            $issues.Add("$($table.name): FK target lacks declared unique key $($target.name)($($fk.referenced_columns -join ','))")
        }
        if ($table.scope -eq 'tenant' -and $target.scope -eq 'tenant' -and ($fk.columns -notcontains 'tenant_id' -or $fk.referenced_columns -notcontains 'tenant_id')) {
            $issues.Add("$($table.name): tenant-to-tenant FK omits tenant_id")
        }
        if ($fk.on_delete -ne 'RESTRICT' -or $fk.on_update -ne 'RESTRICT') { $issues.Add("$($table.name): FK violates RESTRICT convention") }
    }
}
Write-Output "Checked $($schema.tables.Count) tables, $columnCount columns and $fkCount foreign keys."
if ($issues.Count) { $issues | ForEach-Object { Write-Output "ERROR: $_" }; exit 1 }
Write-Output 'PASS: structural contract checks. Business invariants, SQL, RLS and runtime stability remain unverified.'
