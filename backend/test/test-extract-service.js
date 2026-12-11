// backend/test-extract-service.js
const fs = require('fs');
const path = require('path');
const { extractContract } = require('./services/extract.service');

async function runTest() {
  console.log('Start testing extract.service.js...\n');

  // Read the local PDF

  const pdfPath = path.join(__dirname, './samples/contract.pdf');

  if (!fs.existsSync(pdfPath)) {
    console.error('The sample file does not exist. Please put a PDF file in backend/samples/contract.pdf');
    return;
  }

  const buffer = fs.readFileSync(pdfPath);

  const fileObject = {
    buffer,
    originalname: 'contract.pdf',
    mimetype: 'application/pdf'
  };

  //   try {
  //     const result = await extractContract([fileObject]);

  //     console.log('\n🎉 AI  has been sucessfully extracted！return JSON：\n');
  //     console.dir(result, { depth: 10 });
  //   } catch (err) {
  //     console.error('failed test：', err);
  //   }
  // }
  try {
    const result = await extractContract([fileObject]);

    console.log('\n✅ Uploaded files:');
    if (Array.isArray(result.uploaded_files)) {
      for (const f of result.uploaded_files) {
        console.log(`- s3_key: ${f.s3_key}`);
        console.log(`  original_name: ${f.original_name}`);
      }
    } else {
      console.log('(no uploaded_files returned)');
    }

    console.log('\n🎉 AI has been sucessfully extracted！return JSON：\n');
    console.dir(result, { depth: 10 });
  } catch (err) {
    console.error('failed test：', err);
  }
}

runTest();
