// Pipeline mẫu cho widget 3: tải output của GitHub Actions rồi copy tới path đích.
pipeline {
  agent any
  parameters {
    string(name: 'SOURCE_URL', description: 'Link output')
    string(name: 'DEST_PATH', description: 'Path đích')
  }
  stages {
    stage('Validate') {
      steps {
        script {
          if (!params.SOURCE_URL?.trim() || !params.DEST_PATH?.trim()) error 'Thiếu SOURCE_URL hoặc DEST_PATH'
        }
      }
    }
    // Nháy đơn: để shell đọc biến môi trường, tránh chèn lệnh qua tham số.
    stage('Download') {
      steps {
        withCredentials([string(credentialsId: 'github-token', variable: 'GITHUB_TOKEN')]) {
          sh 'curl -fsSL -H "Authorization: Bearer $GITHUB_TOKEN" -o output.zip "$SOURCE_URL"'
        }
      }
    }
    stage('Copy') { steps { sh 'mkdir -p -- "$DEST_PATH" && cp -- output.zip "$DEST_PATH/"' } }
    stage('Verify') { steps { sh 'cmp -- output.zip "$DEST_PATH/output.zip"' } }
  }
}
