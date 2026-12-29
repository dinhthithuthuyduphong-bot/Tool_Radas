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
    // Nếu Azure Blob không cho tải trực tiếp thì thay curl bằng az storage blob download.
    stage('Download') {
      steps { sh 'mkdir -p out && url="${SOURCE_URL%%[?]*}" && curl -fsSL -o "out/${url##*/}" "$SOURCE_URL"' }
    }
    stage('Copy') { steps { sh 'mkdir -p -- "$DEST_PATH" && cp -- out/* "$DEST_PATH/"' } }
    stage('Verify') { steps { sh 'for f in out/*; do cmp -- "$f" "$DEST_PATH/${f##*/}"; done' } }
  }
  post { always { deleteDir() } }
}
