Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

# --- Config ---
$authFilePath = Join-Path $PSScriptRoot "..\auth.js"

# --- Functions ---
function Get-SHA256Hash($val) {
    if ([string]::IsNullOrEmpty($val)) { return "" }
    $sha256 = [System.Security.Cryptography.SHA256]::Create()
    try {
        $bytes = [System.Text.Encoding]::UTF8.GetBytes($val)
        $hashBytes = $sha256.ComputeHash($bytes)
        $sb = New-Object System.Text.StringBuilder
        foreach ($b in $hashBytes) { $null = $sb.Append($b.ToString("x2")) }
        return $sb.ToString()
    }
    finally {
        $sha256.Dispose()
    }
}

function Escape-JsonString([string]$str) {
    if ($null -eq $str) { return "" }
    return $str.Replace('\', '\\').Replace('"', '\"')
}

function Load-Users {
    # Initialize as a List to avoid "Add" method errors
    $userList = New-Object System.Collections.Generic.List[PSObject]
    if (-not (Test-Path $authFilePath)) {
        [System.Windows.Forms.MessageBox]::Show("auth.js が見つかりません:`n$authFilePath", "Error")
        return , $userList
    }

    try {
        $content = Get-Content $authFilePath -Raw -Encoding UTF8
        # Regex to find: { "id": "...", "passwordHash": "..." }
        $pattern = '(?s)\{\s*"id":\s*"((?:\\.|[^"\\])*)",\s*"passwordHash":\s*"([a-fA-F0-9]+)"\s*\}'
        $matches = [regex]::Matches($content, $pattern)
        foreach ($m in $matches) {
            $rawId = $m.Groups[1].Value.Replace('\"', '"').Replace('\\', '\')
            $userList.Add([PSCustomObject]@{
                    id           = $rawId
                    passwordHash = $m.Groups[2].Value
                })
        }
    }
    catch {
        [System.Windows.Forms.MessageBox]::Show("読み込みエラー: " + $_.Exception.Message, "Error")
    }
    # Return with comma to prevent PowerShell from unrolling the collection
    return , $userList
}

function Save-Users($userList) {
    if (-not (Test-Path $authFilePath)) {
        [System.Windows.Forms.MessageBox]::Show("auth.js が見つかりません:`n$authFilePath", "Error")
        return $false
    }
    try {
        $content = Get-Content $authFilePath -Raw -Encoding UTF8
        $usersRegex = '(?s)USERS:\s*\[.*?\],'
        if (-not [regex]::IsMatch($content, $usersRegex)) {
            [System.Windows.Forms.MessageBox]::Show("auth.js 内に USERS 配列が見つかりません。", "Error")
            return $false
        }

        $userStrings = @()
        foreach ($u in $userList) {
            $escapedId = Escape-JsonString $u.id
            $s = "        {`n            `"id`": `"$escapedId`",`n            `"passwordHash`": `"$($u.passwordHash)`"`n        }"
            $userStrings += $s
        }

        if ($userStrings.Count -gt 0) {
            $newBlock = "USERS: [`n" + ($userStrings -join ",`n") + "`n    ],"
        }
        else {
            $newBlock = "USERS: [],"
        }

        $evaluator = [System.Text.RegularExpressions.MatchEvaluator]{ param($m) return $newBlock }
        $newContent = [regex]::Replace($content, $usersRegex, $evaluator, 1)
        [System.IO.File]::WriteAllText($authFilePath, $newContent, (New-Object System.Text.UTF8Encoding $false))
        return $true
    }
    catch {
        [System.Windows.Forms.MessageBox]::Show("保存エラー: " + $_.Exception.Message, "Error")
        return $false
    }
}

# --- GUI ---
try {
    $form = New-Object Windows.Forms.Form
    $form.Text = "Portal User Admin"
    $form.Size = New-Object Drawing.Size(460, 440)
    $form.StartPosition = "CenterScreen"
    $form.FormBorderStyle = "FixedDialog"
    $form.MaximizeBox = $false
    $form.Font = New-Object Drawing.Font("Meiryo UI", 9)

    $lblList = New-Object Windows.Forms.Label
    $lblList.Text = "登録ユーザー一覧"
    $lblList.Location = New-Object Drawing.Point(20, 22)
    $lblList.Size = New-Object Drawing.Size(150, 22)
    $form.Controls.Add($lblList)

    $listBox = New-Object Windows.Forms.ListBox
    $listBox.Location = New-Object Drawing.Point(20, 48)
    $listBox.Size = New-Object Drawing.Size(150, 315)
    $form.Controls.Add($listBox)

    $lblId = New-Object Windows.Forms.Label
    $lblId.Text = "ユーザーID"
    $lblId.Location = New-Object Drawing.Point(190, 48)
    $lblId.Size = New-Object Drawing.Size(220, 22)
    $form.Controls.Add($lblId)

    $txtId = New-Object Windows.Forms.TextBox
    $txtId.Location = New-Object Drawing.Point(190, 72)
    $txtId.Size = New-Object Drawing.Size(220, 25)
    $form.Controls.Add($txtId)

    $lblPw = New-Object Windows.Forms.Label
    $lblPw.Text = "パスワード（新規登録・変更時）"
    $lblPw.Location = New-Object Drawing.Point(190, 118)
    $lblPw.Size = New-Object Drawing.Size(220, 22)
    $form.Controls.Add($lblPw)

    $txtPw = New-Object Windows.Forms.TextBox
    $txtPw.Location = New-Object Drawing.Point(190, 142)
    $txtPw.Size = New-Object Drawing.Size(220, 25)
    $txtPw.PasswordChar = "*"
    $form.Controls.Add($txtPw)

    # Force script:users to be a List
    $script:users = Load-Users

    function RefreshList {
        $listBox.Items.Clear()
        foreach ($u in $script:users) { $null = $listBox.Items.Add($u.id) }
        $txtId.Text = ""
        $txtPw.Text = ""
    }

    $listBox.Add_SelectedIndexChanged({
            if ($listBox.SelectedIndex -ge 0) {
                $selectedId = $listBox.SelectedItem
                foreach ($u in $script:users) {
                    if ($u.id -eq $selectedId) {
                        $txtId.Text = $u.id
                        $txtPw.Text = ""
                        break
                    }
                }
            }
        })

    $btnAdd = New-Object Windows.Forms.Button
    $btnAdd.Text = "追加 / 更新"
    $btnAdd.Location = New-Object Drawing.Point(190, 188)
    $btnAdd.Size = New-Object Drawing.Size(105, 36)
    $btnAdd.Add_Click({
            try {
                $id = $txtId.Text.Trim()
                if ([string]::IsNullOrWhiteSpace($id)) {
                    [System.Windows.Forms.MessageBox]::Show("ユーザーIDを入力してください。", "入力エラー")
                    return
                }

                $existing = $null
                foreach ($u in $script:users) {
                    if ($u.id -eq $id) {
                        $existing = $u
                        break
                    }
                }

                if ($null -ne $existing) {
                    if (-not [string]::IsNullOrEmpty($txtPw.Text)) {
                        $existing.passwordHash = Get-SHA256Hash $txtPw.Text
                        [System.Windows.Forms.MessageBox]::Show("パスワードを更新しました。反映するには下の「auth.js に保存」を押してください。", "更新完了")
                    }
                    else {
                        [System.Windows.Forms.MessageBox]::Show("パスワードを変更する場合は新しいパスワードを入力してください。", "確認")
                        return
                    }
                }
                else {
                    if ([string]::IsNullOrEmpty($txtPw.Text)) {
                        [System.Windows.Forms.MessageBox]::Show("新規ユーザーにはパスワードが必要です。", "入力エラー")
                        return
                    }
                    $h = Get-SHA256Hash $txtPw.Text
                    $null = $script:users.Add([PSCustomObject]@{ id = $id; passwordHash = $h })
                }
                RefreshList
            }
            catch {
                [System.Windows.Forms.MessageBox]::Show("操作エラー: " + $_.Exception.Message, "Error")
            }
        })
    $form.Controls.Add($btnAdd)

    $btnDel = New-Object Windows.Forms.Button
    $btnDel.Text = "削除"
    $btnDel.Location = New-Object Drawing.Point(305, 188)
    $btnDel.Size = New-Object Drawing.Size(105, 36)
    $btnDel.Add_Click({
            if ($listBox.SelectedIndex -ge 0) {
                $sid = $listBox.SelectedItem
                $target = $null
                foreach ($u in $script:users) {
                    if ($u.id -eq $sid) {
                        $target = $u
                        break
                    }
                }
                if ($null -ne $target) {
                    [void]$script:users.Remove($target)
                    RefreshList
                }
            }
            else {
                [System.Windows.Forms.MessageBox]::Show("削除するユーザーを左の一覧から選択してください。", "確認")
            }
        })
    $form.Controls.Add($btnDel)

    $lblNote = New-Object Windows.Forms.Label
    $lblNote.Text = "※ 追加・更新・削除のあと、必ず下のボタンで保存してください。"
    $lblNote.Location = New-Object Drawing.Point(190, 260)
    $lblNote.Size = New-Object Drawing.Size(225, 38)
    $lblNote.ForeColor = [Drawing.Color]::DimGray
    $form.Controls.Add($lblNote)

    $btnSave = New-Object Windows.Forms.Button
    $btnSave.Text = "auth.js に保存"
    $btnSave.Location = New-Object Drawing.Point(190, 312)
    $btnSave.Size = New-Object Drawing.Size(220, 48)
    $btnSave.BackColor = [Drawing.Color]::FromArgb(37, 99, 235)
    $btnSave.ForeColor = [Drawing.Color]::White
    $btnSave.FlatStyle = [Windows.Forms.FlatStyle]::Flat
    $btnSave.Font = New-Object Drawing.Font("Meiryo UI", 10, [Drawing.FontStyle]::Bold)
    $btnSave.Add_Click({
            if (Save-Users $script:users) {
                [System.Windows.Forms.MessageBox]::Show("auth.js へ保存しました。", "保存完了")
            }
        })
    $form.Controls.Add($btnSave)

    RefreshList
    $null = $form.ShowDialog()
}
catch {
    [System.Windows.Forms.MessageBox]::Show("起動エラー: " + $_.Exception.Message, "Error")
}