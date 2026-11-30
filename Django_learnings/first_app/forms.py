from django import forms 
from django.core import validators
from first_app.models import User
from django.contrib.auth.models import User as DUser 
from first_app.models import UserProfileInfo

def check_for_z(value):
    if value[0].lower()!='z':
        raise forms.ValidationError("Name needs to start with z")

class FormName(forms.Form):
    name=forms.CharField(validators=[check_for_z])
    email=forms.EmailField()
    verify_email=forms.EmailField(label="Enter your email again")
    text=forms.CharField(widget=forms.Textarea)
    botcatcher=forms.CharField(required=False,widget=forms.HiddenInput,
                               validators=[validators.MaxLengthValidator(0)])
    
    def clean(self):
        all_cleaned_data=super().clean()
        
        # .get(): a field that failed its own validation is missing from cleaned_data
        email=all_cleaned_data.get('email')
        vemail=all_cleaned_data.get('verify_email')

        if email and vemail and email!=vemail:
            raise forms.ValidationError("Email not matching!!!")
        
class NewUserForm(forms.ModelForm):
    class Meta:
        model=User
        fields='__all__'
        
        
class UserForm(forms.ModelForm):
    password = forms.CharField(widget=forms.PasswordInput())
    
    class Meta:
        model = DUser
        fields=('username','email','password')
        
        
class UserProfileInfoForm(forms.ModelForm):
    class Meta:
        model =  UserProfileInfo
        fields = ('portfolio_site','profile_pic')